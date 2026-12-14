import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildReturnIcs, downloadReturnIcs } from '../../src/utils/returnCalendar';

const makeEvent = (overrides = {}) => buildReturnIcs({
  reservationId: 'reservation-8',
  itemTitle: 'Cordless drill',
  endDate: '2030-01-03',
  ...overrides,
});

describe('return calendar export', () => {
  it('uses the return day as an all-day event start', () => {
    const ics = makeEvent();
    expect(ics).toContain('DTSTART;VALUE=DATE:20300103');
    expect(ics).toMatch(/DTSTAMP:\d{8}T\d{6}Z/);
    expect(ics).toContain(`URL:${window.location.origin}/reservations/reservation-8`);
    expect(ics).toContain('SEQUENCE:0');
  });

  it('uses a relative reservation URL when window is unavailable', () => {
    vi.stubGlobal('window', undefined);
    try {
      expect(makeEvent({ reservationId: 'loan/8' })).toContain('URL:/reservations/loan%2F8');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses the following day as the exclusive event end', () => {
    expect(makeEvent()).toContain('DTEND;VALUE=DATE:20300104');
  });

  it('rolls the return date into the next year', () => {
    expect(makeEvent({ endDate: '2030-12-31' })).toContain('DTEND;VALUE=DATE:20310101');
  });

  it('handles the leap day after February 28', () => {
    expect(makeEvent({ endDate: '2028-02-28' })).toContain('DTEND;VALUE=DATE:20280229');
  });

  it('rejects invalid return dates', () => {
    expect(() => makeEvent({ endDate: 'not-a-date' })).toThrow(RangeError);
    expect(() => makeEvent({ endDate: new Date(Number.NaN) })).toThrow(RangeError);
  });

  it('escapes special characters in the summary and keeps a stable UID', () => {
    const title = 'Saw, fine; \\backslash\nnext';
    const first = makeEvent({ itemTitle: title });
    const second = makeEvent({ itemTitle: title });
    expect(first).toContain(String.raw`SUMMARY:Return Saw\, fine\; \\backslash\nnext`);
    expect(first.match(/^UID:.*$/m)?.[0]).toBe(second.match(/^UID:.*$/m)?.[0]);
  });

  it('uses CRLF line endings throughout', () => {
    const ics = makeEvent();
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
    expect(ics.replace(/\r\n/g, '')).not.toContain('\r');
  });

  it('folds long lines at 75 octets and can be unfolded intact', () => {
    const title = 'T'.repeat(100);
    const ics = makeEvent({ itemTitle: title });
    const physicalLines = ics.split('\r\n').filter(Boolean);
    const unfolded = ics.replace(/\r\n[ ]/g, '').replace(/\r\n/g, '');
    expect(physicalLines.every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
    expect(unfolded).toContain(`SUMMARY:Return ${title}`);
  });

  it('folds long Arabic titles without exceeding 75 UTF-8 octets or splitting characters', () => {
    const title = 'مفتاح'.repeat(12);
    const ics = makeEvent({ itemTitle: title });
    const physicalLines = ics.split('\r\n').filter(Boolean);
    const unfolded = ics.replace(/\r\n[ ]/g, '').replace(/\r\n/g, '');
    const continuationLines = physicalLines.filter((line) => line.startsWith(' '));
    expect(physicalLines.every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
    expect(continuationLines.every((line) => !line.startsWith('  '))).toBe(true);
    expect(unfolded).toContain(`SUMMARY:Return ${title}`);
  });

  it('revokes the download URL after 1000 milliseconds', () => {
    vi.useFakeTimers();
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:return-calendar'),
      revokeObjectURL,
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      downloadReturnIcs({ reservationId: 'reservation-8', itemTitle: 'Cordless drill', endDate: '2030-01-03' });
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(999);
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:return-calendar');
    } finally {
      click.mockRestore();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('keeps the return day unchanged across time zones', () => {
    const originalTimezone = process.env.TZ;
    const endDate = new Date(Date.UTC(2030, 2, 10));
    try {
      process.env.TZ = 'Pacific/Kiritimati';
      const first = makeEvent({ endDate });
      process.env.TZ = 'America/Los_Angeles';
      const second = makeEvent({ endDate });
      expect(first.match(/^DTSTART;VALUE=DATE:(\d{8})$/m)?.[1]).toBe('20300310');
      expect(second.match(/^DTSTART;VALUE=DATE:(\d{8})$/m)?.[1]).toBe('20300310');
    } finally {
      if (originalTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = originalTimezone;
    }
  });
});
