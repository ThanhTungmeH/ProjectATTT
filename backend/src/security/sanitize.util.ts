/**
 * Bộ lọc dữ liệu đầu vào chống Stored XSS (HTML Sanitization)
 * Loại bỏ toàn bộ các thẻ độc hại: <script>, <iframe>, <object>, javascript:, các event handlers (onerror, onload, ...)
 */
export function sanitizeString(input: string): string {
  if (!input || typeof input !== 'string') return input;

  // 1. Loại bỏ cặp thẻ script và nội dung bên trong
  let clean = input.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

  // 2. Loại bỏ các thẻ nhúng nguy hiểm
  clean = clean.replace(/<\/?(iframe|object|embed|svg|link|meta|style|base)[^>]*>/gi, '');

  // 3. Loại bỏ các thuộc tính event handler dạng on* (onerror, onload, onclick, onmouseover...)
  clean = clean.replace(/\s+on\w+\s*=\s*(['"]).*?\1/gi, '');
  clean = clean.replace(/\s+on\w+\s*=\s*[^>\s]+/gi, '');

  // 4. Loại bỏ giao thức javascript: trong src, href
  clean = clean.replace(/javascript:[^"'>]*/gi, '');

  // 5. Chuyển đổi các ký tự nguy hiểm thành HTML Entities an toàn
  clean = clean
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');

  return clean.trim();
}

/**
 * Đệ quy làm sạch toàn bộ đối tượng hoặc mảng JSON
 */
export function sanitizePayload<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') {
    return sanitizeString(obj) as unknown as T;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizePayload(item)) as unknown as T;
  }
  if (typeof obj === 'object') {
    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(obj)) {
      cleaned[key] = sanitizePayload(value);
    }
    return cleaned as T;
  }
  return obj;
}
