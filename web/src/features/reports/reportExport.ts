import { jsPDF } from 'jspdf';
import type { AttendanceReport } from './attendanceReport';

export type ReportViewMode = 'worker' | 'site';

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildAttendanceCsv(report: AttendanceReport, viewMode: ReportViewMode): string {
  const lines: string[] = [];

  if (viewMode === 'worker') {
    lines.push('Worker,Skill,Present,Half-Day,Absent,Leave,Payable Days,OT Hours');
    for (const row of report.byWorker) {
      lines.push(
        [
          row.workerName,
          row.skill,
          row.presentDays,
          row.halfDays,
          row.absentDays,
          row.leaveDays,
          row.payableDays,
          row.otHours,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  } else {
    lines.push('Site,Workers,Present,Half-Day,Absent,Leave,Payable Days,OT Hours');
    for (const row of report.bySite) {
      lines.push(
        [
          row.siteName,
          row.workerCount,
          row.presentDays,
          row.halfDays,
          row.absentDays,
          row.leaveDays,
          row.payableDays,
          row.otHours,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  lines.push(
    [
      'TOTAL',
      '',
      report.totals.presentDays,
      report.totals.halfDays,
      report.totals.absentDays,
      report.totals.leaveDays,
      report.totals.payableDays,
      report.totals.otHours,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return lines.join('\r\n');
}

export function buildAttendancePdfBlob(
  report: AttendanceReport,
  viewMode: ReportViewMode
): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Brand palette (JME Gunmetal Steel + Safety Orange-Red)
  const steelDark: [number, number, number] = [45, 49, 53];
  const brandOrange: [number, number, number] = [232, 62, 24];
  const slateText: [number, number, number] = [51, 65, 85];
  const mutedText: [number, number, number] = [100, 116, 139];
  const borderLight: [number, number, number] = [226, 232, 240];
  const zebraBg: [number, number, number] = [248, 250, 252];

  // 1. Top Branded Header Banner
  doc.setFillColor(...steelDark);
  doc.roundedRect(margin, 12, contentWidth, 24, 3, 3, 'F');
  doc.setFillColor(...brandOrange);
  doc.rect(margin, 12, 3, 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('ATTENDANCE SUMMARY REPORT', margin + 7, 21);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text('Jay Mahaveer Engineers · Where Steel Meets Skill', margin + 7, 27);
  doc.text(`Generated: ${new Date().toLocaleString()}`, margin + 7, 32);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  const periodLabel =
    report.from === report.to ? report.from : `${report.from}  to  ${report.to}`;
  doc.text(periodLabel, pageWidth - margin - 4, 21, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    viewMode === 'worker' ? 'View: By Worker' : 'View: By Site',
    pageWidth - margin - 4,
    27,
    { align: 'right' }
  );

  // 2. KPI Summary Strip (4 Cards)
  let y = 42;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...steelDark);
  doc.text('Attendance Summary', margin, y);
  y += 3;

  const cardGap = 3;
  const cardWidth = (contentWidth - cardGap * 3) / 4;
  const cards: Array<{
    label: string;
    value: string;
    color: [number, number, number];
  }> = [
    { label: 'Present', value: String(report.totals.presentDays), color: [4, 120, 87] },
    { label: 'Half-Day', value: String(report.totals.halfDays), color: [180, 83, 9] },
    {
      label: 'Absent / Leave',
      value: `${report.totals.absentDays} / ${report.totals.leaveDays}`,
      color: [190, 18, 60],
    },
    {
      label: 'Payable / OT',
      value: `${report.totals.payableDays}d · ${report.totals.otHours}h`,
      color: [30, 41, 59],
    },
  ];

  cards.forEach((card, idx) => {
    const cx = margin + idx * (cardWidth + cardGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...borderLight);
    doc.roundedRect(cx, y, cardWidth, 17, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(...card.color);
    doc.text(card.value, cx + cardWidth / 2, y + 8, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...mutedText);
    doc.text(card.label, cx + cardWidth / 2, y + 14, { align: 'center' });
  });

  // 3. Table Section
  y += 25;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...steelDark);
  doc.text(
    viewMode === 'worker' ? 'Worker Breakdown' : 'Site Breakdown',
    margin,
    y
  );
  y += 3;

  // Column x-positions (right-aligned for numeric columns)
  const colNameX = margin + 3;
  const colSubX = margin + 58;
  const colPX = margin + 102;
  const colHX = margin + 118;
  const colAX = margin + 134;
  const colLX = margin + 148;
  const colPayX = margin + 165;
  const colOtX = pageWidth - margin - 3;

  const drawTableHeader = (topY: number): number => {
    doc.setFillColor(238, 242, 247);
    doc.rect(margin, topY, contentWidth, 8, 'F');
    doc.setDrawColor(...borderLight);
    doc.line(margin, topY + 8, pageWidth - margin, topY + 8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...steelDark);
    const textY = topY + 5.5;
    doc.text(viewMode === 'worker' ? 'Worker' : 'Site', colNameX, textY);
    doc.text(viewMode === 'worker' ? 'Skill' : 'Workers', colSubX, textY);
    doc.text('P', colPX, textY, { align: 'right' });
    doc.text('H', colHX, textY, { align: 'right' });
    doc.text('A', colAX, textY, { align: 'right' });
    doc.text('L', colLX, textY, { align: 'right' });
    doc.text('Payable', colPayX, textY, { align: 'right' });
    doc.text('OT (h)', colOtX, textY, { align: 'right' });
    return topY + 8;
  };

  y = drawTableHeader(y);

  interface TableRow {
    name: string;
    sub: string;
    p: number;
    h: number;
    a: number;
    l: number;
    payable: number;
    ot: number;
  }

  const rows: TableRow[] =
    viewMode === 'worker'
      ? report.byWorker.map((r) => ({
          name: r.workerName,
          sub: r.skill || '-',
          p: r.presentDays,
          h: r.halfDays,
          a: r.absentDays,
          l: r.leaveDays,
          payable: r.payableDays,
          ot: r.otHours,
        }))
      : report.bySite.map((r) => ({
          name: r.siteName,
          sub: String(r.workerCount),
          p: r.presentDays,
          h: r.halfDays,
          a: r.absentDays,
          l: r.leaveDays,
          payable: r.payableDays,
          ot: r.otHours,
        }));

  const rowHeight = 7.5;
  rows.forEach((row, index) => {
    if (y + rowHeight > pageHeight - 20) {
      doc.addPage();
      y = drawTableHeader(14);
    }

    if (index % 2 === 1) {
      doc.setFillColor(...zebraBg);
      doc.rect(margin, y, contentWidth, rowHeight, 'F');
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...slateText);
    const textY = y + 5.2;
    doc.text(row.name.slice(0, 26), colNameX, textY);
    doc.setTextColor(...mutedText);
    doc.text(row.sub.slice(0, 18), colSubX, textY);

    doc.setTextColor(4, 120, 87);
    doc.text(String(row.p), colPX, textY, { align: 'right' });
    doc.setTextColor(180, 83, 9);
    doc.text(String(row.h), colHX, textY, { align: 'right' });
    doc.setTextColor(190, 18, 60);
    doc.text(String(row.a), colAX, textY, { align: 'right' });
    doc.setTextColor(...slateText);
    doc.text(String(row.l), colLX, textY, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(String(row.payable), colPayX, textY, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.text(String(row.ot), colOtX, textY, { align: 'right' });

    doc.setDrawColor(...borderLight);
    doc.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);
    y += rowHeight;
  });

  // Totals row
  if (y + 9 > pageHeight - 18) {
    doc.addPage();
    y = drawTableHeader(14);
  }
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 8.5, 'F');
  doc.setDrawColor(...steelDark);
  doc.line(margin, y, pageWidth - margin, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...steelDark);
  const totalY = y + 5.8;
  doc.text('TOTAL', colNameX, totalY);
  doc.text(String(report.totals.presentDays), colPX, totalY, { align: 'right' });
  doc.text(String(report.totals.halfDays), colHX, totalY, { align: 'right' });
  doc.text(String(report.totals.absentDays), colAX, totalY, { align: 'right' });
  doc.text(String(report.totals.leaveDays), colLX, totalY, { align: 'right' });
  doc.text(String(report.totals.payableDays), colPayX, totalY, { align: 'right' });
  doc.text(String(report.totals.otHours), colOtX, totalY, { align: 'right' });

  // 4. Footer with page numbers on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...mutedText);
    doc.text(
      'Generated by Jay Mahaveer Engineers Attendance PWA',
      margin,
      pageHeight - 8
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 8, {
      align: 'right',
    });
  }

  return doc.output('blob');
}

export async function shareOrDownloadFile(options: {
  blob: Blob;
  filename: string;
  title: string;
  text: string;
}): Promise<'shared' | 'downloaded'> {
  const { blob, filename, title, text } = options;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = new File([blob], filename, { type: blob.type });
    const canShareFiles =
      typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;

    if (canShareFiles) {
      await navigator.share({ title, text, files: [file] });
      return 'shared';
    }
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return 'downloaded';
}
