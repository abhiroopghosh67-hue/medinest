export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function parseImgbbInput(rawInput) {
  if (typeof rawInput !== 'string' || !rawInput.trim()) {
    return { valid: false, error: 'Image URL or IMGBB embed code is required.' };
  }
  const trimmed = rawInput.trim();
  let extractedUrl = '';
  let sourceType = 'direct_url';

  const bbMatch = trimmed.match(/\[img\]\s*(https:\/\/[^\s\[\]"'<>]+)\s*\[\/img\]/i);
  if (bbMatch) {
    extractedUrl = bbMatch[1];
    sourceType = 'imgbb_bbcode';
  } else {
    const htmlMatch = trimmed.match(/<img[^>]+src=["'](https:\/\/[^"'\s<>]+)["'][^>]*>/i);
    if (htmlMatch) {
      extractedUrl = htmlMatch[1];
      sourceType = 'imgbb_html';
    } else if (/^https:\/\/[^\s"'<>]+$/i.test(trimmed)) {
      extractedUrl = trimmed;
      sourceType = 'direct_url';
    }
  }

  if (!extractedUrl) {
    return { valid: false, error: 'Provide a valid HTTPS URL, IMGBB HTML embed code, or IMGBB BBCode.' };
  }

  try {
    const parsed = new URL(extractedUrl);
    if (parsed.protocol !== 'https:') {
      return { valid: false, error: 'Only HTTPS image URLs are allowed.' };
    }
    return { valid: true, imageUrl: parsed.toString(), sourceType };
  } catch {
    return { valid: false, error: 'Malformed URL.' };
  }
}
