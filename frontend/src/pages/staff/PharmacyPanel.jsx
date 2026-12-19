import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Pill,
  FileText,
  ShoppingBag,
  PackageCheck,
  AlertTriangle,
  Receipt,
} from 'lucide-react';
import { DashboardShell } from '../../layouts/DashboardShell.jsx';
import { useApp } from '../../contexts/AppContext.jsx';
import { api, getApiError } from '../../services/api.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import { CardGridSkeleton, EmptyState, ErrorState } from '../../components/Skeletons.jsx';

export function PharmacyPanel() {
  const { notify } = useApp();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [inventory, setInventory] = useState([]);
  const [ordersData, setOrdersData] = useState({ orders: [], prescriptions: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [medForm, setMedForm] = useState({
    name: '',
    genericName: '',
    batchNumber: '',
    expiryDate: '',
    unitPrice: 50,
    stockQty: 100,
    lowStockThreshold: 20,
  });

  const [dispenseForm, setDispenseForm] = useState({
    patientId: '',
    prescriptionId: '',
    medId: '',
    quantity: 1,
  });

  const loadPharmacy = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [invRes, ordRes] = await Promise.all([api.get('/pharmacy/inventory'), api.get('/pharmacy/orders')]);
      setInventory(invRes.data.items || []);
      setOrdersData(ordRes.data);
    } catch (err) {
      setError(getApiError(err, 'Unable to load Pharmacy dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPharmacy();
  }, [loadPharmacy]);

  const lowStockItems = inventory.filter((m) => Number(m.stockQty) <= Number(m.lowStockThreshold || 20));

  const addMedicine = async (e) => {
    e.preventDefault();
    try {
      await api.post('/pharmacy/inventory', medForm);
      notify('Medicine added to inventory.', 'success');
      setMedForm({ name: '', genericName: '', batchNumber: '', expiryDate: '', unitPrice: 50, stockQty: 100, lowStockThreshold: 20 });
      await loadPharmacy();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const dispenseOrder = async (e) => {
    e.preventDefault();
    try {
      await api.post('/pharmacy/orders', {
        patientId: dispenseForm.patientId,
        prescriptionId: dispenseForm.prescriptionId,
        items: [{ medId: dispenseForm.medId, quantity: Number(dispenseForm.quantity) }],
      });
      notify('Prescription medicine dispensed and stock updated.', 'success');
      setDispenseForm({ patientId: '', prescriptionId: '', medId: '', quantity: 1 });
      await loadPharmacy();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Pharmacy Dashboard', icon: LayoutDashboard },
    { id: 'inventory', label: 'Medicine Inventory', icon: Pill },
    { id: 'prescriptions', label: 'Prescriptions', icon: FileText },
    { id: 'orders', label: 'Medicine Orders', icon: ShoppingBag },
    { id: 'stock', label: 'Stock Management', icon: PackageCheck },
    { id: 'lowstock', label: 'Low Stock Alerts', icon: AlertTriangle },
    { id: 'billing', label: 'Pharmacy Billing', icon: Receipt },
  ];

  return (
    <DashboardShell
      title={navItems.find((n) => n.id === activeTab)?.label || 'Pharmacy Staff'}
      roleLabel="Pharmacy Department"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
    >
      {loading && inventory.length === 0 ? (
        <CardGridSkeleton count={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadPharmacy} />
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Total Medicines', val: inventory.length },
                { label: 'Low Stock Alerts', val: lowStockItems.length },
                { label: 'Dispensed Orders', val: ordersData.orders.length },
                { label: 'Active Prescriptions', val: ordersData.prescriptions.length },
              ].map((c) => (
                <div key={c.label} className="card-surface p-4">
                  <p className="text-xs font-semibold text-ink-muted">{c.label}</p>
                  <p className="mt-2 text-2xl font-extrabold text-ink">{c.val}</p>
                </div>
              ))}
            </div>
          )}

          {(activeTab === 'inventory' || activeTab === 'stock') && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form onSubmit={addMedicine} className="card-surface space-y-3 p-5">
                <h2 className="text-base font-bold text-ink">Add Medicine to Stock</h2>
                <input type="text" placeholder="Medicine Name" className="input-field" value={medForm.name} onChange={(e) => setMedForm({ ...medForm, name: e.target.value })} required />
                <input type="text" placeholder="Generic Name" className="input-field" value={medForm.genericName} onChange={(e) => setMedForm({ ...medForm, genericName: e.target.value })} />
                <div className="grid grid-cols-2 gap-3">
                  <input type="text" placeholder="Batch #" className="input-field" value={medForm.batchNumber} onChange={(e) => setMedForm({ ...medForm, batchNumber: e.target.value })} />
                  <input type="date" placeholder="Expiry Date" className="input-field" value={medForm.expiryDate} onChange={(e) => setMedForm({ ...medForm, expiryDate: e.target.value })} />
                  <input type="number" placeholder="Unit Price (Rs.)" className="input-field" value={medForm.unitPrice} onChange={(e) => setMedForm({ ...medForm, unitPrice: e.target.value })} required />
                  <input type="number" placeholder="Stock Quantity" className="input-field" value={medForm.stockQty} onChange={(e) => setMedForm({ ...medForm, stockQty: e.target.value })} required />
                </div>
                <button type="submit" className="btn-primary text-xs">Save Medicine</button>
              </form>

              <div className="space-y-2">
                {inventory.map((m) => (
                  <div key={m.medId} className="card-surface flex items-center justify-between gap-3 p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{m.name} (Rs. {m.unitPrice})</p>
                      <p className="text-xs text-ink-muted">Stock: {m.stockQty} | Threshold: {m.lowStockThreshold}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.patch(`/pharmacy/inventory/${m.medId}`, { stockQty: Number(m.stockQty) + 25 });
                        notify(`Restocked ${m.name} (+25).`, 'success');
                        await loadPharmacy();
                      }}
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      +25 Stock
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'prescriptions' && (
            <div className="space-y-3">
              {ordersData.prescriptions.length === 0 ? (
                <EmptyState title="No prescriptions available" />
              ) : (
                ordersData.prescriptions.map((rx) => (
                  <div key={rx.prescriptionId} className="card-surface flex flex-wrap justify-between gap-3 p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{rx.prescriptionId} - {rx.patientName} ({rx.patientId})</p>
                      <p className="text-xs text-ink-muted">Dr. {rx.doctorName} | Medicines: {(rx.medicines || []).map((m) => m.name).join(', ')}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDispenseForm({ ...dispenseForm, patientId: rx.patientId, prescriptionId: rx.prescriptionId });
                        setActiveTab('orders');
                      }}
                      className="btn-primary px-3 py-1.5 text-xs"
                    >
                      Dispense Rx
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {(activeTab === 'orders' || activeTab === 'billing') && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form onSubmit={dispenseOrder} className="card-surface space-y-3 p-5">
                <h2 className="text-base font-bold text-ink">Dispense Against Valid Prescription</h2>
                <input type="text" placeholder="Patient ID (MN-PAT-...)" className="input-field" value={dispenseForm.patientId} onChange={(e) => setDispenseForm({ ...dispenseForm, patientId: e.target.value })} required />
                <input type="text" placeholder="Prescription ID (MN-RX-...)" className="input-field" value={dispenseForm.prescriptionId} onChange={(e) => setDispenseForm({ ...dispenseForm, prescriptionId: e.target.value })} required />
                <select className="input-field" value={dispenseForm.medId} onChange={(e) => setDispenseForm({ ...dispenseForm, medId: e.target.value })} required>
                  <option value="">Select Medicine</option>
                  {inventory.map((m) => (
                    <option key={m.medId} value={m.medId}>{m.name} (Stock: {m.stockQty}, Rs. {m.unitPrice})</option>
                  ))}
                </select>
                <input type="number" min={1} placeholder="Quantity" className="input-field" value={dispenseForm.quantity} onChange={(e) => setDispenseForm({ ...dispenseForm, quantity: e.target.value })} required />
                <button type="submit" className="btn-primary text-xs">Dispense & Generate Pharmacy Bill</button>
              </form>

              <div className="space-y-3">
                {ordersData.orders.length === 0 ? (
                  <EmptyState title="No pharmacy orders yet" />
                ) : (
                  ordersData.orders.map((o) => (
                    <div key={o.orderId} className="card-surface p-4 text-sm">
                      <div className="flex justify-between">
                        <span className="font-bold text-ink">{o.orderId} - {o.patientName}</span>
                        <StatusBadge status="Completed" />
                      </div>
                      <p className="text-xs text-ink-muted">Rx: {o.prescriptionId} | Total: Rs. {o.totalAmount}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'lowstock' && (
            lowStockItems.length === 0 ? (
              <EmptyState title="All medicines have healthy stock levels" />
            ) : (
              <div className="space-y-2">
                {lowStockItems.map((m) => (
                  <div key={m.medId} className="card-surface flex justify-between border-amber-300 bg-amber-50 p-4 text-sm">
                    <span className="font-bold text-amber-950">{m.name}</span>
                    <span className="font-bold text-danger">Remaining Stock: {m.stockQty}</span>
                  </div>
                ))}
              </div>
            )
          )}
        </>
      )}
    </DashboardShell>
  );
}
