const UTF8_ENCODER = new TextEncoder();

function dateFromReturnDay(endDate) {
  if (endDate instanceof Date) {
    if (Number.isNaN(endDate.getTime())) throw new RangeError('A valid return date is required');
    return new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate()));
  }

  if (typeof endDate !== 'string') throw new RangeError('A valid return date is required');
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(endDate);
  if (!match) throw new RangeError('A valid return date is required');

  const [, yearText, monthText, dayText] = match;
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(Number(yearText), Number(monthText) - 1, Number(dayText));
  if (
    date.getUTCFullYear() !== Number(yearText)
    || date.getUTCMonth() !== Number(monthText) - 1
    || date.getUTCDate() !== Number(dayText)
  ) {
    throw new RangeError('A valid return date is required');
  }
  return date;
}

function formatIcsDate(date) {
  const year = date.getUTCFullYear();
  if (year < 0 || year > 9999) throw new RangeError('Return date is outside the supported range');
  return `${String(year).padStart(4, '0')}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}`;
}

function escapeIcsText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function foldLine(line) {
  const chunks = [];
  let chunk = '';
  let chunkBytes = 0;
  let byteLimit = 75;
  for (const character of line) {
    const characterBytes = UTF8_ENCODER.encode(character).length;
    if (chunkBytes + characterBytes > byteLimit) {
      chunks.push(chunk);
      chunk = character;
      chunkBytes = characterBytes;
      byteLimit = 74;
    } else {
      chunk += character;
      chunkBytes += characterBytes;
    }
  }
  chunks.push(chunk);
  return chunks.join('\r\n ');
}

export function buildReturnIcs({ reservationId, itemTitle, endDate }) {
  const start = dateFromReturnDay(endDate);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const encodedId = encodeURIComponent(String(reservationId ?? ''));
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ShareShed//Return Calendar//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:reservation-${encodedId}@shareshed.local`,
    'SEQUENCE:0',
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${formatIcsDate(start)}`,
    `DTEND;VALUE=DATE:${formatIcsDate(end)}`,
    `SUMMARY:${escapeIcsText(`Return ${itemTitle ?? ''}`)}`,
    `URL:${typeof window !== 'undefined' ? `${window.location.origin}/reservations/${encodedId}` : `/reservations/${encodedId}`}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

export function downloadReturnIcs({ reservationId, itemTitle, endDate }) {
  const content = buildReturnIcs({ reservationId, itemTitle, endDate });
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const safeTitle = String(itemTitle || 'item')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .trim()
    .replace(/[. ]+$/g, '') || 'item';
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `return-${safeTitle}.ics`;
  link.hidden = true;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}
