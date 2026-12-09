import { describe, expect, it, vi } from 'vitest';
import type { AttendanceReport } from './attendanceReport';
import {
  buildAttendanceCsv,
  buildAttendancePdfBlob,
  shareOrDownloadFile,
} from './reportExport';

const sampleReport: AttendanceReport = {
  from: '2026-11-01',
  to: '2026-11-30',
  siteId: null,
  workerId: null,
  byWorker: [
    {
      workerId: 'w-1',
      workerName: 'Ramesh, Jr.',
      skill: 'Mason',
      presentDays: 20,
      halfDays: 2,
      absentDays: 1,
      leaveDays: 0,
      payableDays: 21,
      otHours: 5.5,
    },
  ],
  bySite: [
    {
      siteId: 's-1',
      siteName: 'Metro Site',
      workerCount: 1,
      presentDays: 20,
      halfDays: 2,
      absentDays: 1,
      leaveDays: 0,
      payableDays: 21,
      otHours: 5.5,
    },
  ],
  totals: {
    presentDays: 20,
    halfDays: 2,
    absentDays: 1,
    leaveDays: 0,
    payableDays: 21,
    otHours: 5.5,
  },
};

describe('reportExport (T3-07)', () => {
  it('builds RFC-4180 CSV for worker and site views', () => {
    const workerCsv = buildAttendanceCsv(sampleReport, 'worker');
    expect(workerCsv).toContain('Worker,Skill,Present,Half-Day,Absent,Leave,Payable Days,OT Hours');
    expect(workerCsv).toContain('"Ramesh, Jr.",Mason,20,2,1,0,21,5.5');
    expect(workerCsv).toContain('TOTAL,,20,2,1,0,21,5.5');

    const siteCsv = buildAttendanceCsv(sampleReport, 'site');
    expect(siteCsv).toContain('Site,Workers,Present,Half-Day,Absent,Leave,Payable Days,OT Hours');
    expect(siteCsv).toContain('Metro Site,1,20,2,1,0,21,5.5');
  });

  it('builds a valid multi-page PDF blob using jsPDF', () => {
    const manyWorkersReport: AttendanceReport = {
      ...sampleReport,
      byWorker: Array.from({ length: 40 }, (_, i) => ({
        ...sampleReport.byWorker[0],
        workerId: `w-${i}`,
        workerName: `Worker ${i + 1}`,
      })),
    };
    const blob = buildAttendancePdfBlob(manyWorkersReport, 'worker');
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(1000);
  });

  it('uses Web Share API when file sharing is supported', async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    vi.stubGlobal('navigator', { share: shareMock, canShare: canShareMock });

    const blob = new Blob(['test'], { type: 'text/csv' });
    const result = await shareOrDownloadFile({
      blob,
      filename: 'report.csv',
      title: 'Attendance Report',
      text: 'Summary',
    });

    expect(result).toBe('shared');
    expect(shareMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
