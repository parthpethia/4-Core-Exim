/**
 * RFC-4180 compliant CSV parsing and formula-injection-safe export helpers
 * for bulk catalog management (4,000+ products).
 */

/**
 * Neutralize spreadsheet formula injection (=, +, -, @, \t, \r) and RFC-4180 escape.
 */
export function escapeCsvCell(val) {
  if (val == null) return '';
  let str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generate a CSV from products and trigger a browser download.
 * Supports full export including primary image URL and JSON specifications.
 */
export function exportProductsToCsv(products, categories = [], filenameSuffix = '') {
  const catMap = {};
  categories.forEach((c) => { catMap[c.id] = c.name; });

  const headers = [
    'id', 'name', 'category_id', 'category_name', 'brand', 'manufacturer', 'marketer',
    'price', 'currency', 'strength', 'packaging_size', 'packaging_type',
    'salt_composition', 'country_of_origin', 'origin_country_code', 'minimum_order_quantity',
    'storage', 'treatment', 'description', 'thumbnail_url', 'images', 'is_active'
  ];

  const rows = products.map((p) => [
    p.id,
    p.name,
    p.category,
    catMap[p.category] || p.category,
    p.brand,
    p.manufacturer,
    p.marketer,
    p.price,
    p.currency,
    p.strength,
    p.packagingSize,
    p.packagingType,
    p.saltComposition,
    p.countryOfOrigin,
    p.originCountryCode,
    p.minimumOrderQuantity,
    p.storage,
    p.treatment,
    p.description,
    p.thumbnailUrl || (Array.isArray(p.images) ? p.images[0] : ''),
    Array.isArray(p.images) ? p.images.filter(Boolean).join('|') : '',
    p.isActive !== false ? 'true' : 'false'
  ].map(escapeCsvCell).join(','));

  const csv = `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `4core-exim-catalog${filenameSuffix ? `-${filenameSuffix}` : ''}-${date}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Full RFC-4180 CSV parser that handles quoted multiline values, escaped quotes,
 * CRLF/LF line endings, and optional UTF-8 BOM.
 */
export function parseCsv(rawText) {
  const text = rawText.replace(/^\uFEFF/, '');
  const records = [];
  let record = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      record.push(field.trim());
      field = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      record.push(field.trim());
      field = '';
      if (record.some((cell) => cell !== '')) records.push(record);
      record = [];
      i++;
    } else if (ch === '\n' || ch === '\r') {
      record.push(field.trim());
      field = '';
      if (record.some((cell) => cell !== '')) records.push(record);
      record = [];
    } else {
      field += ch;
    }
  }

  record.push(field.trim());
  if (record.some((cell) => cell !== '')) records.push(record);

  if (records.length < 2) return { headers: [], rows: [] };

  const headers = records[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const rows = records.slice(1).map((values, idx) => {
    const row = {};
    headers.forEach((h, j) => {
      row[h] = values[j] !== undefined ? values[j] : '';
    });
    row.__lineNumber = idx + 2;
    return row;
  });

  return { headers, rows };
}
