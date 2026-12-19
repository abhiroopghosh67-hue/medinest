import crypto from 'node:crypto';

/**
 * Strip HTML tags, control characters, and dangerous schemes from plain string inputs.
 */
export function sanitizeText(value, maxLength = 2000) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\0/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Recursively sanitize strings in an object payload without mutating numbers/booleans/arrays of valid shapes.
 */
export function sanitizePayload(input) {
  if (typeof input === 'string') return sanitizeText(input);
  if (Array.isArray(input)) return input.map((item) => sanitizePayload(item));
  if (input && typeof input === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      out[sanitizeText(k, 100)] = sanitizePayload(v);
    }
    return out;
  }
  return input;
}

/**
 * Safely extract a verified HTTPS image URL from:
 * 1. Direct URL (https://...)
 * 2. IMGBB HTML Embed Code (<a ...><img src="https://i.ibb.co/..." ...></a>)
 * 3. IMGBB BBCode ([img]https://i.ibb.co/...[/img] or [url=...][img]...[/img][/url])
 * Never executes or stores raw HTML.
 */
export function parseImgbbOrImageUrl(rawInput) {
  if (typeof rawInput !== 'string') {
    throw new Error('Image input must be a string.');
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Image URL or embed code is required.');
  }

  let extractedUrl = '';
  let sourceType = 'direct_url';

  // Detect IMGBB BBCode [img]URL[/img]
  const bbMatch = trimmed.match(/\[img\]\s*(https:\/\/[^\s\[\]"'<>]+)\s*\[\/img\]/i);
  if (bbMatch) {
    extractedUrl = bbMatch[1];
    sourceType = 'imgbb_bbcode';
  } else {
    // Detect HTML <img src="URL">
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
    throw new Error(
      'Invalid image input. Provide a valid HTTPS image URL, IMGBB HTML embed code, or IMGBB BBCode.'
    );
  }

  let parsed;
  try {
    parsed = new URL(extractedUrl);
  } catch {
    throw new Error('Malformed image URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only secure HTTPS image URLs are permitted.');
  }

  const host = parsed.hostname.toLowerCase();
  const isPrivateHost =
    host === 'localhost' ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host === '0.0.0.0';
  if (isPrivateHost) {
    throw new Error('Local or private network URLs are not allowed.');
  }

  return {
    imageUrl: parsed.toString(),
    sourceType,
  };
}

/**
 * Generate structured human-readable business IDs (e.g., MN-PAT-2026-A8F21C).
 */
export function generateRecordId(prefix) {
  const year = new Date().getFullYear();
  const random = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MN-${prefix}-${year}-${random}`;
}
