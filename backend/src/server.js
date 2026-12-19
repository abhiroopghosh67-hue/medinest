import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import hpp from 'hpp';
import compression from 'compression';
import { Server as SocketIOServer } from 'socket.io';
import { env } from './config/env.js';
import { getAuthAdmin, getDb } from './config/firebaseAdmin.js';
import { apiLimiter } from './middleware/rateLimiters.js';

import publicRoutes from './routes/publicRoutes.js';
import authRoutes from './routes/authRoutes.js';
import patientRoutes from './routes/patientRoutes.js';
import appointmentPaymentRoutes from './routes/appointmentPaymentRoutes.js';
import doctorRoutes from './routes/doctorRoutes.js';
import receptionistRoutes from './routes/receptionistRoutes.js';
import mediaRoutes from './routes/mediaRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import clinicalOpsRoutes from './routes/clinicalOpsRoutes.js';

const app = express();
const server = http.createServer(app);

// Strict CORS configuration
const corsOptions = {
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (env.corsOrigins.includes(origin)) return callback(null, true);
    return callback(new Error(`Origin ${origin} not permitted by CORS policy.`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

// Security middleware
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors(corsOptions));
app.use(hpp());
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use('/api', apiLimiter);

// Socket.IO with Firebase ID Token verification
const io = new SocketIOServer(server, {
  cors: {
    origin: env.corsOrigins,
    credentials: true,
  },
});

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next();
    const decoded = await getAuthAdmin().verifyIdToken(token);
    socket.userUid = decoded.uid;
    const userSnap = await getDb().collection('users').doc(decoded.uid).get();
    socket.userRole = userSnap.exists ? userSnap.data().role : 'guest';
    return next();
  } catch {
    return next();
  }
});

io.on('connection', (socket) => {
  if (socket.userUid) {
    socket.join(`user:${socket.userUid}`);
  }
  socket.on('join:doctorQueue', ({ doctorId, date }) => {
    if (doctorId && date && socket.userUid) {
      socket.join(`doctor:${doctorId}:${date}`);
    }
  });
});

app.set('io', io);

// API Routes
app.use('/api/public', publicRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/patient', patientRoutes);
app.use('/api', appointmentPaymentRoutes);
app.use('/api/doctor', doctorRoutes);
app.use('/api/receptionist', receptionistRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', clinicalOpsRoutes);

// 404 Handler
app.use((req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Production-safe Error Handler (never leaks stack traces in production)
app.use((err, req, res, next) => {
  const status = err.statusCode || 500;
  const payload = {
    error: env.isProd && status === 500 ? 'An internal server error occurred.' : err.message || 'Server error',
  };
  if (!env.isProd) {
    payload.code = err.code;
  }
  res.status(status).json(payload);
});

server.listen(env.port, () => {
  console.log(`MediNest backend listening on port ${env.port} (${env.nodeEnv})`);
});
