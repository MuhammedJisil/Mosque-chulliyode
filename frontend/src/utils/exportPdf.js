import jsPDF from 'jspdf';
import 'jspdf-autotable';

let cachedFontBase64 = null;

const loadNotoSansFont = async (doc) => {
  try {
    if (!cachedFontBase64) {
      const res = await fetch('/fonts/NotoSans-Regular.ttf');
      if (!res.ok) throw new Error('Font file fetch failed');
      const buffer = await res.arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(buffer);
      const len = bytes.byteLength;
      const CHUNK = 8192;
      for (let i = 0; i < len; i += CHUNK) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CHUNK, len)));
      }
      cachedFontBase64 = btoa(binary);
    }
    doc.addFileToVFS('NotoSans.ttf', cachedFontBase64);
    doc.addFont('NotoSans.ttf', 'NotoSans', 'normal');
    doc.addFont('NotoSans.ttf', 'NotoSans', 'bold');
    doc.setFont('NotoSans', 'normal');
    return true;
  } catch (err) {
    console.warn('Could not load custom NotoSans font for PDF, falling back to Helvetica:', err);
    return false;
  }
};

/**
 * Currency formatter for jsPDF with ₹ symbol (no space between symbol and amount).
 */
export const fmtPdfAmount = (num) =>
  '₹' + Number(num || 0).toLocaleString('en-IN');

/**
 * Clean donor / party name to avoid duplicate parent formatting
 * e.g. "NAME (Parent: NAME)" -> "NAME"
 */
export const cleanDonorName = (name) => {
  if (name === '' || name === null || name === undefined) return '';
  if (typeof name !== 'string') return name;
  const trimmed = name.trim();
  if (trimmed === '') return '';
  const dupMatch = trimmed.match(/^(.+?)\s*\([Pp]arent:\s*\1\s*\)$/i);
  if (dupMatch) return dupMatch[1].trim();
  const parentMatch = trimmed.match(/^(.*?)\s*\([Pp]arent:\s*(.*?)\)$/i);
  if (parentMatch) {
    const p1 = parentMatch[1].trim();
    const p2 = parentMatch[2].trim();
    if (p1.toLowerCase() === p2.toLowerCase()) {
      return p1;
    }
  }
  return trimmed;
};

export const exportToPdf = async ({
  title = 'Masjid al noor Financial Statement',
  subtitle = '',
  dateRange = 'All Records',
  columns = [],
  rows = [],
  summaryRows = [],
  fileName = 'masjid_al_noor_statement.pdf',
  orientation = 'portrait', // 'portrait' | 'landscape'
  includeSlNo = true,
}) => {
  const finalOrientation = orientation === 'landscape' ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation: finalOrientation,
    unit: 'pt',
    format: 'a4'
  });

  const fontLoaded = await loadNotoSansFont(doc);
  const fontName = fontLoaded ? 'NotoSans' : 'helvetica';

  // If font failed to load, fallback to replace ₹ with Rs.
  const safe = (str) => {
    if (typeof str !== 'string') return str;
    return fontLoaded ? str : str.replace(/₹/g, 'Rs.');
  };

  const pageW = doc.internal.pageSize.width;
  const pageH = doc.internal.pageSize.height;

  // Auto-prepend sequential number column (#) if not present
  let finalColumns = [...columns];
  let finalRows = rows.map(r => [...r]);

  const hasSlNo = finalColumns.length > 0 && (
    finalColumns[0] === '#' ||
    String(finalColumns[0]).toLowerCase() === 'sl. no.' ||
    String(finalColumns[0]).toLowerCase() === 'sl no' ||
    String(finalColumns[0]).toLowerCase() === 'no'
  );

  if (includeSlNo && !hasSlNo) {
    finalColumns = ['#', ...finalColumns];
    finalRows = finalRows.map((r, idx) => [idx + 1, ...r]);
  }

  // ── Emerald Green Header Banner ─────────────────────────────────────────────
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 0, pageW, 80, 'F');

  // Main title
  doc.setFont(fontName, 'bold');
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text('Masjid al noor', pageW / 2, 30, { align: 'center' });

  // Subtitle
  doc.setFont(fontName, 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(220, 252, 231);
  doc.text('sirajul huda sangam chulliyode', pageW / 2, 48, { align: 'center' });

  // Report type label
  doc.setFontSize(12);
  doc.setTextColor(236, 253, 245);
  doc.text(safe(title).toUpperCase(), pageW / 2, 66, { align: 'center' });

  // ── Metadata ────────────────────────────────────────────────────────────────
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  const printDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
  doc.text(`Generated On: ${printDate}`, 30, 105);
  doc.text(`Period / Filter: ${dateRange}`, 30, 120);
  if (subtitle) {
    doc.text(safe(subtitle), pageW - 30, 105, { align: 'right' });
  }

  // ── Table with Clear Grid Borders and Legible Font Size ─────────────────────
  const safeRows = finalRows.map(row =>
    row.map(cell => (typeof cell === 'string' ? safe(cleanDonorName(cell)) : cell))
  );

  let tableBody = safeRows;
  if (tableBody.length === 0) {
    tableBody = [
      [{
        content: 'No records found for the selected period / criteria',
        colSpan: Math.max(finalColumns.length, 1),
        styles: { halign: 'center', textColor: [100, 116, 139], fontStyle: 'italic', cellPadding: 12 }
      }]
    ];
  }

  const isWide = finalColumns.length > 7;
  const tableFontSize = finalOrientation === 'portrait' ? (isWide ? 9.5 : 10) : (isWide ? 10 : 10.5);
  const tableHeadFontSize = tableFontSize + 1;

  doc.autoTable({
    startY: 135,
    head: [finalColumns.map(c => safe(c))],
    body: tableBody,
    theme: 'grid',
    styles: {
      font: fontName,
      fontSize: tableFontSize,
      cellPadding: finalOrientation === 'portrait' && isWide ? 4 : 5,
      overflow: 'linebreak',
      textColor: [15, 23, 42],
      lineWidth: 0.6,
      lineColor: [140, 150, 165]
    },
    headStyles: {
      fillColor: [6, 78, 59],
      textColor: [255, 255, 255],
      font: fontName,
      fontStyle: 'bold',
      fontSize: tableHeadFontSize,
      halign: 'left',
      lineWidth: 0.6,
      lineColor: [6, 78, 59]
    },
    tableLineColor: [140, 150, 165],
    tableLineWidth: 0.6,
    columnStyles: {
      0: { cellWidth: 26, halign: 'center' }
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    margin: { left: 30, right: 30 },
    didDrawPage: () => {
      const str = `Page ${doc.internal.getNumberOfPages()}`;
      doc.setFont(fontName, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(148, 163, 184);
      doc.text(str, pageW / 2, pageH - 18, { align: 'center' });
    }
  });

  // ── Summary box ─────────────────────────────────────────────────────────────
  let finalY = doc.lastAutoTable.finalY + 18;

  if (summaryRows && summaryRows.length > 0) {
    const boxW = Math.min(280, pageW - 60);
    const boxX = pageW - 30 - boxW;
    const rowH = 19;
    const boxH = (summaryRows.length * rowH) + 16;

    if (finalY + boxH > pageH - 70) {
      doc.addPage();
      finalY = 40;
    }

    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(boxX, finalY, boxW, boxH, 4, 4, 'FD');

    let sumY = finalY + 16;
    summaryRows.forEach(item => {
      doc.setFont(fontName, item.bold ? 'bold' : 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(
        item.highlight ? 5 : 51,
        item.highlight ? 150 : 65,
        item.highlight ? 105 : 85
      );
      doc.text(safe(item.label || ''), boxX + 12, sumY);
      doc.text(safe(item.value || ''), boxX + boxW - 12, sumY, { align: 'right' });
      sumY += rowH;
    });

    finalY = finalY + boxH + 25;
  }

  // ── Signatures ──────────────────────────────────────────────────────────────
  if (finalY + 50 > pageH - 40) {
    doc.addPage();
    finalY = 60;
  }

  doc.setFont(fontName, 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.line(30, finalY + 30, 180, finalY + 30);
  doc.text('Prepared By (Staff / Admin)', 30, finalY + 45);

  doc.line(pageW - 200, finalY + 30, pageW - 30, finalY + 30);
  doc.text('Approved By (President / Treasurer)', pageW - 200, finalY + 45);

  doc.save(fileName);
};

/**
 * Dedicated Family Census / Survey PDF Export
 * Exports member name, division, job, family members (adults, children), and family notes/ages.
 */
export const exportFamilySurveyPdf = async ({
  members = [],
  division = 'All Divisions',
  fileName = 'mahallu_family_survey_report.pdf',
  orientation = 'landscape'
}) => {
  const finalOrientation = orientation === 'portrait' ? 'portrait' : 'landscape';
  const doc = new jsPDF({
    orientation: finalOrientation,
    unit: 'pt',
    format: 'a4'
  });

  const fontLoaded = await loadNotoSansFont(doc);
  const fontName = fontLoaded ? 'NotoSans' : 'helvetica';

  const safe = (str) => {
    if (typeof str !== 'string') return str;
    return fontLoaded ? str : str.replace(/₹/g, 'Rs. ');
  };

  const pageW = doc.internal.pageSize.width;
  const pageH = doc.internal.pageSize.height;

  // Header banner
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 0, pageW, 75, 'F');

  doc.setFont(fontName, 'bold');
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text('Masjid al noor', pageW / 2, 28, { align: 'center' });

  doc.setFont(fontName, 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(220, 252, 231);
  doc.text('sirajul huda sangam chulliyode', pageW / 2, 45, { align: 'center' });

  doc.setFontSize(12);
  doc.setTextColor(236, 253, 245);
  doc.text('MAHALLU MEMBERS & FAMILY CENSUS SURVEY REPORT', pageW / 2, 63, { align: 'center' });

  // Metadata
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  const printDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
  doc.text(`Generated On: ${printDate}`, 30, 95);
  doc.text(`Division / Area: ${division}`, 30, 108);

  const totalMembers = members.length;
  const totalAdults = members.reduce((sum, m) => sum + (m.hasFamily ? (parseInt(m.adultsCount) || 0) : 0), 0);
  const totalChildren = members.reduce((sum, m) => sum + (m.hasFamily ? (parseInt(m.childrenCount) || 0) : 0), 0);
  const totalIndividuals = totalMembers + totalAdults + totalChildren;

  doc.text(`Total Houses: ${totalMembers} | Adults: ${totalAdults} | Children: ${totalChildren} | Population: ${totalIndividuals}`, pageW - 30, 95, { align: 'right' });

  const columns = [
    '#',
    'Head of House / Member',
    'Phone',
    'Division / Area',
    'Job / Profession',
    'Adults',
    'Children',
    'Family Details & Ages',
    'Amount'
  ];

  let rows = [];
  if (members && members.length > 0) {
    rows = members.map((m, idx) => [
      idx + 1,
      m.name || '-',
      m.phone || '-',
      m.division || '-',
      m.job || '-',
      m.hasFamily ? (m.adultsCount || 0) : '-',
      m.hasFamily ? (m.childrenCount || 0) : '-',
      m.familyDetails || (m.hasFamily ? 'Family registered' : 'Single Member'),
      '' // Blank amount column for manual entry after taking printout
    ]);
  } else {
    // If no members registered yet, provide 15 clean blank survey rows for printout
    rows = Array.from({ length: 15 }, (_, idx) => [
      idx + 1,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      ''
    ]);
  }

  const safeRows = rows.map(row =>
    row.map(cell => (typeof cell === 'string' ? (cell === '' ? '' : safe(cleanDonorName(cell))) : cell))
  );

  doc.autoTable({
    startY: 120,
    head: [columns.map(c => safe(c))],
    body: safeRows,
    theme: 'grid',
    styles: {
      font: fontName,
      fontSize: finalOrientation === 'portrait' ? 9.5 : 10.5,
      cellPadding: finalOrientation === 'portrait' ? 4 : 4.5,
      overflow: 'linebreak',
      textColor: [15, 23, 42],
      lineWidth: 0.6,
      lineColor: [140, 150, 165]
    },
    headStyles: {
      fillColor: [6, 78, 59],
      textColor: [255, 255, 255],
      font: fontName,
      fontStyle: 'bold',
      fontSize: finalOrientation === 'portrait' ? 10 : 11.5,
      halign: 'left',
      lineWidth: 0.6,
      lineColor: [6, 78, 59]
    },
    tableLineColor: [140, 150, 165],
    tableLineWidth: 0.6,
    columnStyles: finalOrientation === 'portrait' ? {
      0: { cellWidth: 22, halign: 'center' },
      1: { cellWidth: 95 },
      2: { cellWidth: 65 },
      3: { cellWidth: 60 },
      4: { cellWidth: 60 },
      5: { cellWidth: 32, halign: 'center' },
      6: { cellWidth: 32, halign: 'center' },
      7: { cellWidth: 90 },
      8: { cellWidth: 50, halign: 'center' }
    } : {
      0: { cellWidth: 26, halign: 'center' },
      5: { cellWidth: 36, halign: 'center' },
      6: { cellWidth: 38, halign: 'center' },
      8: { cellWidth: 55, halign: 'center' }
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    margin: { left: finalOrientation === 'portrait' ? 20 : 30, right: finalOrientation === 'portrait' ? 20 : 30 },
    didDrawPage: () => {
      const str = `Page ${doc.internal.getNumberOfPages()}`;
      doc.setFont(fontName, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(148, 163, 184);
      doc.text(str, pageW / 2, pageH - 15, { align: 'center' });
    }
  });

  const cleanFileName = (fileName || 'mahallu_family_survey_report.pdf').replace(/[\/\\]/g, '_');
  doc.save(cleanFileName);
};

/**
 * Dedicated Madrasa Students & Family Survey PDF Export
 * Includes blank 'Amount' column for handwriting upon printout.
 */
export const exportMadrasaSurveyPdf = async ({
  students = [],
  division = 'All Divisions',
  fileName = 'madrasa_family_survey_report.pdf',
  orientation = 'landscape'
}) => {
  const finalOrientation = orientation === 'portrait' ? 'portrait' : 'landscape';
  const doc = new jsPDF({
    orientation: finalOrientation,
    unit: 'pt',
    format: 'a4'
  });

  const fontLoaded = await loadNotoSansFont(doc);
  const fontName = fontLoaded ? 'NotoSans' : 'helvetica';

  const safe = (str) => {
    if (typeof str !== 'string') return str;
    return fontLoaded ? str : str.replace(/₹/g, 'Rs. ');
  };

  const pageW = doc.internal.pageSize.width;
  const pageH = doc.internal.pageSize.height;

  // Header banner
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 0, pageW, 75, 'F');

  doc.setFont(fontName, 'bold');
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text('Masjid al noor', pageW / 2, 28, { align: 'center' });

  doc.setFont(fontName, 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(220, 252, 231);
  doc.text('sirajul huda sangam chulliyode', pageW / 2, 45, { align: 'center' });

  doc.setFontSize(12);
  doc.setTextColor(236, 253, 245);
  doc.text('MADRASA SIRAJUL HUDA - STUDENTS & FAMILY SURVEY REPORT', pageW / 2, 63, { align: 'center' });

  // Metadata
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  const printDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
  doc.text(`Generated On: ${printDate}`, 30, 95);
  doc.text(`Division / Area: ${division}`, 30, 108);

  const totalFamilies = students.length;
  const totalKids = students.reduce((sum, s) => sum + (parseInt(s.studentsCount) || 1), 0);
  doc.text(`Total Families: ${totalFamilies} | Enrolled Students: ${totalKids}`, pageW - 30, 95, { align: 'right' });

  const columns = [
    '#',
    'Parent / Member Name',
    'Phone',
    'Division / Area',
    'Job / Profession',
    'Students',
    'Student Name(s) / Class',
    'Amount'
  ];

  let rows = [];
  if (students && students.length > 0) {
    rows = students.map((s, idx) => {
      const parentName = cleanDonorName(s.parentName || s.member?.name || '-');
      const phone = s.parentPhone || s.member?.phone || '-';
      const div = s.division || s.member?.division || '-';
      const job = s.job || s.member?.job || '-';
      const count = `${s.studentsCount || 1}`;
      let studentDetails = (s.studentName && typeof s.studentName === 'string' && s.studentName.trim().toLowerCase() !== (typeof parentName === 'string' ? parentName.trim().toLowerCase() : ''))
        ? s.studentName
        : '-';
      if (s.classLevel) {
        studentDetails = studentDetails !== '-' ? `${studentDetails} (Class ${s.classLevel})` : `Class ${s.classLevel}`;
      }
      return [
        idx + 1,
        parentName,
        phone,
        div,
        job,
        count,
        studentDetails,
        '' // Blank Amount column for manual fill-in upon printout
      ];
    });
  } else {
    // If no students registered yet, provide 15 clean blank survey rows for printout & manual survey entry
    rows = Array.from({ length: 15 }, (_, idx) => [
      idx + 1,
      '',
      '',
      '',
      '',
      '',
      '',
      ''
    ]);
  }

  const safeRows = rows.map(row =>
    row.map(cell => (typeof cell === 'string' ? (cell === '' ? '' : safe(cleanDonorName(cell))) : cell))
  );

  doc.autoTable({
    startY: 120,
    head: [columns.map(c => safe(c))],
    body: safeRows,
    theme: 'grid',
    styles: {
      font: fontName,
      fontSize: finalOrientation === 'portrait' ? 9.5 : 10.5,
      cellPadding: finalOrientation === 'portrait' ? 4 : 4.5,
      overflow: 'linebreak',
      textColor: [15, 23, 42],
      lineWidth: 0.6,
      lineColor: [140, 150, 165]
    },
    headStyles: {
      fillColor: [6, 78, 59],
      textColor: [255, 255, 255],
      font: fontName,
      fontStyle: 'bold',
      fontSize: finalOrientation === 'portrait' ? 10 : 11.5,
      halign: 'left',
      lineWidth: 0.6,
      lineColor: [6, 78, 59]
    },
    tableLineColor: [140, 150, 165],
    tableLineWidth: 0.6,
    columnStyles: finalOrientation === 'portrait' ? {
      0: { cellWidth: 24, halign: 'center' },
      1: { cellWidth: 105 },
      2: { cellWidth: 70 },
      3: { cellWidth: 65 },
      4: { cellWidth: 65 },
      5: { cellWidth: 35, halign: 'center' },
      6: { cellWidth: 95 },
      7: { cellWidth: 60, halign: 'center' }
    } : {
      0: { cellWidth: 26, halign: 'center' },
      5: { cellWidth: 46, halign: 'center' },
      7: { cellWidth: 65, halign: 'center' }
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    margin: { left: finalOrientation === 'portrait' ? 20 : 30, right: finalOrientation === 'portrait' ? 20 : 30 },
    didDrawPage: () => {
      const str = `Page ${doc.internal.getNumberOfPages()}`;
      doc.setFont(fontName, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(148, 163, 184);
      doc.text(str, pageW / 2, pageH - 15, { align: 'center' });
    }
  });

  const cleanFileName = (fileName || 'madrasa_family_survey.pdf').replace(/[\/\\]/g, '_');
  doc.save(cleanFileName);
};

/**
 * Generate official Single Income Bill Receipt (A5 Landscape)
 */
export const exportSingleIncomeReceiptPdf = async (item) => {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a5'
  });

  const fontLoaded = await loadNotoSansFont(doc);
  const fontName = fontLoaded ? 'NotoSans' : 'helvetica';
  const pageW = doc.internal.pageSize.width;
  const pageH = doc.internal.pageSize.height;

  const safe = (str) => {
    if (!str && str !== 0) return '-';
    const s = String(str);
    return fontLoaded ? s : s.replace(/₹/g, 'Rs. ');
  };

  // Format date as DD/MM/YYYY
  let dateFormatted = '-';
  if (item.date) {
    const d = new Date(item.date);
    if (!isNaN(d.getTime())) {
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      dateFormatted = `${day}/${month}/${year}`;
    }
  }

  // Outer Border Box
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(1);
  doc.roundedRect(20, 18, pageW - 40, pageH - 36, 6, 6, 'S');

  // Header Banner
  doc.setFillColor(5, 150, 105);
  doc.roundedRect(21, 19, pageW - 42, 58, 5, 5, 'F');

  // Header Mosque Details
  doc.setFont(fontName, 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text('Masjid al noor', 35, 42);

  doc.setFont(fontName, 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(220, 252, 231);
  doc.text('sirajul huda sangam chulliyode • PIN: 679332', 35, 57);

  // Receipt Badge on Right
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(pageW - 195, 28, 160, 24, 4, 4, 'F');
  doc.setFont(fontName, 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(5, 150, 105);
  doc.text('OFFICIAL INCOME RECEIPT', pageW - 115, 44, { align: 'center' });

  // Receipt Info Strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.rect(21, 78, pageW - 42, 28, 'FD');

  const receiptNo = item.receiptNo || `RCP-INC-${String(item.id).padStart(5, '0')}`;
  doc.setFont(fontName, 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Receipt No: ${receiptNo}`, 35, 96);
  doc.text(`Date: ${dateFormatted}`, pageW - 35, 96, { align: 'right' });

  // Details Grid
  let curY = 124;
  const drawRow = (label, value) => {
    if (!value && value !== 0) return;
    doc.setFont(fontName, 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(label, 35, curY);

    doc.setFont(fontName, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);

    const safeVal = safe(value);
    const maxValW = pageW - 45 - 175; // ~375 pt
    const lines = doc.splitTextToSize(safeVal, maxValW);
    doc.text(lines, 175, curY);

    const rowH = Math.max(lines.length * 13, 19);
    curY += rowH + 3;
  };

  const rawDonorName = cleanDonorName(item.donorName || 'General Donor');
  const donorDisplayName = item.donorIdNumber
    ? `${rawDonorName} [ID: #${item.donorIdNumber}]`
    : rawDonorName;

  drawRow('Received From (Donor):', donorDisplayName);

  if (item.donorPhone || item.donorAddress) {
    const contactParts = [item.donorPhone, item.donorAddress];
    if (item.donorIdNumber && !item.donorName) {
      contactParts.push(`Member ID: #${item.donorIdNumber}`);
    }
    const contactInfo = contactParts.filter(Boolean).join(' • ');
    drawRow('Contact / Address:', contactInfo);
  }

  drawRow('Income Category / Head:', item.category || 'General Donation');
  drawRow('Payment Mode:', item.paymentMode || 'Cash');

  if (item.description) {
    drawRow('Particulars / Remarks:', item.description);
  }

  // Amount Highlight Box
  const boxY = Math.max(curY + 4, 236);
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(110, 231, 183);
  doc.setLineWidth(1.5);
  doc.roundedRect(35, boxY, pageW - 70, 46, 6, 6, 'FD');

  doc.setFont(fontName, 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(4, 120, 87);
  doc.text('AMOUNT RECEIVED:', 48, boxY + 18);

  const amtFormatted = safe(`₹${Number(item.amount || 0).toLocaleString('en-IN')}`);
  doc.setFont(fontName, 'bold');
  doc.setFontSize(17);
  doc.setTextColor(5, 150, 105);
  doc.text(amtFormatted, 48, boxY + 38);

  // Status Stamp inside Box
  doc.setFont(fontName, 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(4, 120, 87);
  doc.text('PAID & ACKNOWLEDGED ✓', pageW - 48, boxY + 28, { align: 'right' });

  // Signature lines at bottom
  const sigY = pageH - 52;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.8);
  doc.line(35, sigY, 190, sigY);
  doc.line(pageW - 190, sigY, pageW - 35, sigY);

  doc.setFont(fontName, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Treasurer / Authorized Signature', 35, sigY + 14);
  doc.text('Secretary / Seal', pageW - 35, sigY + 14, { align: 'right' });

  // Footer blessing
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text('May Allah accept this contribution and bless your family with barakah.', pageW / 2, pageH - 18, { align: 'center' });

  const cleanName = (item.donorName || 'income').replace(/[^a-zA-Z0-9]/g, '_');
  doc.save(`Receipt_${receiptNo}_${cleanName}.pdf`);
};

/**
 * Generate official Single Expense Voucher Bill (A5 Landscape)
 */
export const exportSingleExpenseVoucherPdf = async (item) => {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a5'
  });

  const fontLoaded = await loadNotoSansFont(doc);
  const fontName = fontLoaded ? 'NotoSans' : 'helvetica';
  const pageW = doc.internal.pageSize.width;
  const pageH = doc.internal.pageSize.height;

  const safe = (str) => {
    if (!str && str !== 0) return '-';
    const s = String(str);
    return fontLoaded ? s : s.replace(/₹/g, 'Rs. ');
  };

  // Format date as DD/MM/YYYY
  let dateFormatted = '-';
  if (item.date) {
    const d = new Date(item.date);
    if (!isNaN(d.getTime())) {
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      dateFormatted = `${day}/${month}/${year}`;
    }
  }

  // Outer Border Box
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(1);
  doc.roundedRect(20, 18, pageW - 40, pageH - 36, 6, 6, 'S');

  // Header Banner (Slate themed for expense)
  doc.setFillColor(15, 23, 42); // slate-900
  doc.roundedRect(21, 19, pageW - 42, 58, 5, 5, 'F');

  doc.setFont(fontName, 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text('Masjid al noor', 35, 42);

  doc.setFont(fontName, 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text('sirajul huda sangam chulliyode • PIN: 679332', 35, 57);

  // Voucher Badge on Right
  doc.setFillColor(225, 29, 72); // rose-600
  doc.roundedRect(pageW - 205, 28, 170, 24, 4, 4, 'F');
  doc.setFont(fontName, 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text('PAYMENT EXPENSE VOUCHER', pageW - 120, 44, { align: 'center' });

  // Voucher Info Strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.rect(21, 78, pageW - 42, 28, 'FD');

  const voucherNo = `VCH-EXP-${String(item.id).padStart(5, '0')}`;
  doc.setFont(fontName, 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Voucher No: ${voucherNo}`, 35, 96);
  doc.text(`Date: ${dateFormatted}`, pageW - 35, 96, { align: 'right' });

  // Details Grid
  let curY = 124;
  const drawRow = (label, value) => {
    if (!value && value !== 0) return;
    doc.setFont(fontName, 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(label, 35, curY);

    doc.setFont(fontName, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);

    const safeVal = safe(value);
    const maxValW = pageW - 45 - 175; // ~375 pt
    const lines = doc.splitTextToSize(safeVal, maxValW);
    doc.text(lines, 175, curY);

    const rowH = Math.max(lines.length * 13, 19);
    curY += rowH + 3;
  };

  const recipientDisplayName = item.paidToIdNumber
    ? `${item.paidTo || '-'} [ID: #${item.paidToIdNumber}]`
    : (item.paidTo || '-');

  drawRow('Paid To (Recipient / Vendor):', recipientDisplayName);
  drawRow('Expense Category:', item.category || 'General Expense');

  if (item.purpose) {
    drawRow('Purpose of Payment:', item.purpose);
  }

  drawRow('Payment Mode:', item.paymentMode || 'Cash');

  if (item.description) {
    drawRow('Particulars / Remarks:', item.description);
  }

  // Amount Highlight Box
  const boxY = Math.max(curY + 4, 236);
  doc.setFillColor(255, 241, 242); // rose-50
  doc.setDrawColor(253, 164, 175); // rose-300
  doc.setLineWidth(1.5);
  doc.roundedRect(35, boxY, pageW - 70, 46, 6, 6, 'FD');

  doc.setFont(fontName, 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(190, 18, 60);
  doc.text('TOTAL AMOUNT DISBURSED:', 48, boxY + 18);

  const amtFormatted = safe(`₹${Number(item.amount || 0).toLocaleString('en-IN')}`);
  doc.setFont(fontName, 'bold');
  doc.setFontSize(17);
  doc.setTextColor(225, 29, 72);
  doc.text(amtFormatted, 48, boxY + 38);

  // Status Stamp inside Box
  doc.setFont(fontName, 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(190, 18, 60);
  doc.text('DISBURSED & VERIFIED ✓', pageW - 48, boxY + 28, { align: 'right' });

  // Signature lines at bottom
  const sigY = pageH - 52;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.8);
  doc.line(35, sigY, 190, sigY);
  doc.line(pageW - 190, sigY, pageW - 35, sigY);

  doc.setFont(fontName, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Passed & Prepared By', 35, sigY + 14);
  doc.text('Approved By (President / Treasurer)', pageW - 35, sigY + 14, { align: 'right' });

  const cleanName = (item.paidTo || item.category || 'expense').replace(/[^a-zA-Z0-9]/g, '_');
  doc.save(`Voucher_${voucherNo}_${cleanName}.pdf`);
};

/**
 * Dedicated Category-Wise Financial Summary PDF Export
 * Lists all Income categories first, followed by all Expense categories,
 * with subtotals for each section, overall summary box, and signatures.
 */
export const exportCategorySummaryPdf = async ({
  title = 'Category-Wise Financial Summary',
  subtitle = '',
  dateRange = 'All Records',
  openingBalance = 0,
  incomeCategories = [],
  expenseCategories = [],
  summaryRows = [],
  fileName = 'masjid_al_noor_category_summary.pdf',
  orientation = 'landscape',
}) => {
  const finalOrientation = orientation === 'landscape' ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation: finalOrientation,
    unit: 'pt',
    format: 'a4'
  });

  const fontLoaded = await loadNotoSansFont(doc);
  const fontName = fontLoaded ? 'NotoSans' : 'helvetica';

  const safe = (str) => {
    if (typeof str !== 'string') return str;
    return fontLoaded ? str : str.replace(/₹/g, 'Rs.');
  };

  const pageW = doc.internal.pageSize.width;
  const pageH = doc.internal.pageSize.height;
  const tableFontSize = finalOrientation === 'portrait' ? 10 : 10.5;
  const tableHeadFontSize = tableFontSize + 1;

  // ── Emerald Green Header Banner ─────────────────────────────────────────────
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 0, pageW, 80, 'F');

  doc.setFont(fontName, 'bold');
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text('Masjid al noor', pageW / 2, 30, { align: 'center' });

  doc.setFont(fontName, 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(220, 252, 231);
  doc.text('sirajul huda sangam chulliyode', pageW / 2, 48, { align: 'center' });

  doc.setFontSize(12);
  doc.setTextColor(236, 253, 245);
  doc.text(safe(title).toUpperCase(), pageW / 2, 66, { align: 'center' });

  // ── Metadata ────────────────────────────────────────────────────────────────
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  const printDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
  doc.text(`Generated On: ${printDate}`, 30, 105);
  doc.text(`Period / Filter: ${dateRange}`, 30, 120);
  if (subtitle) {
    doc.text(safe(subtitle), pageW - 30, 105, { align: 'right' });
  }

  const drawPageNumber = () => {
    const str = `Page ${doc.internal.getNumberOfPages()}`;
    doc.setFont(fontName, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(148, 163, 184);
    doc.text(str, pageW / 2, pageH - 18, { align: 'center' });
  };

  // ── Section 1: INCOME CATEGORIES ────────────────────────────────────────────
  let cursorY = 142;
  doc.setFont(fontName, 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(6, 95, 70);
  doc.text('INCOME CATEGORIES', 30, cursorY);
  cursorY += 8;

  const openingBalNum = Number(openingBalance || 0);
  const totalIncomeCount = incomeCategories.reduce((sum, i) => sum + Number(i.count || 0), 0);
  const totalIncomeAmt = incomeCategories.reduce((sum, i) => sum + Number(i.total || 0), 0);

  const openingRow = [
    '-',
    'Opening Balance (Prior to Period)',
    '-',
    safe(fmtPdfAmount(openingBalNum))
  ];

  const incomeBody = incomeCategories.length > 0
    ? [
        openingRow,
        ...incomeCategories.map((item, idx) => [
          idx + 1,
          safe(item.category || 'Uncategorized'),
          `${item.count || 0}`,
          safe(fmtPdfAmount(item.total))
        ]),
        [
          '',
          openingBalNum !== 0 ? 'Total Income (This Period)' : 'Total Income',
          `${totalIncomeCount}`,
          safe(fmtPdfAmount(totalIncomeAmt))
        ],
        ...(openingBalNum !== 0
          ? [[
              '',
              'Total Available (Opening + Income)',
              '-',
              safe(fmtPdfAmount(openingBalNum + totalIncomeAmt))
            ]]
          : [])
      ]
    : [
        openingRow,
        [{
          content: 'No income records found for the selected period',
          colSpan: 4,
          styles: { halign: 'center', textColor: [100, 116, 139], fontStyle: 'italic', cellPadding: 10 }
        }]
      ];

  doc.autoTable({
    startY: cursorY,
    head: [['#', 'Income Category', 'Entries', safe('Total Income (₹)')]],
    body: incomeBody,
    theme: 'grid',
    styles: {
      font: fontName,
      fontSize: tableFontSize,
      cellPadding: 5,
      overflow: 'linebreak',
      textColor: [15, 23, 42],
      lineWidth: 0.6,
      lineColor: [140, 150, 165]
    },
    headStyles: {
      fillColor: [6, 78, 59],
      textColor: [255, 255, 255],
      font: fontName,
      fontStyle: 'bold',
      fontSize: tableHeadFontSize,
      lineWidth: 0.6,
      lineColor: [6, 78, 59]
    },
    columnStyles: {
      0: { cellWidth: 32, halign: 'center' },
      2: { cellWidth: 70, halign: 'center' },
      3: { cellWidth: 140, halign: 'right' }
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        // Highlight Opening Balance row at the top of the Income section
        if (data.row.index === 0) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fillColor = [240, 253, 244];
          data.cell.styles.textColor = [6, 95, 70];
        }
        // Highlight subtotal row(s) at the bottom
        if (incomeCategories.length > 0) {
          const isLastRow = data.row.index === incomeBody.length - 1;
          const isSecondLastSubtotal = openingBalNum !== 0 && data.row.index === incomeBody.length - 2;
          if (isLastRow || isSecondLastSubtotal) {
            data.cell.styles.fontStyle = 'bold';
            data.cell.styles.fillColor = [236, 253, 245];
            data.cell.styles.textColor = [6, 95, 70];
          }
        }
      }
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    margin: { left: 30, right: 30 },
    didDrawPage: drawPageNumber
  });

  // ── Section 2: EXPENSE CATEGORIES ───────────────────────────────────────────
  cursorY = doc.lastAutoTable.finalY + 24;
  if (cursorY > pageH - 120) {
    doc.addPage();
    cursorY = 40;
  }

  doc.setFont(fontName, 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(159, 18, 57);
  doc.text('EXPENSE CATEGORIES', 30, cursorY);
  cursorY += 8;

  const totalExpenseCount = expenseCategories.reduce((sum, i) => sum + Number(i.count || 0), 0);
  const totalExpenseAmt = expenseCategories.reduce((sum, i) => sum + Number(i.total || 0), 0);

  const expenseBody = expenseCategories.length > 0
    ? [
        ...expenseCategories.map((item, idx) => [
          idx + 1,
          safe(item.category || 'Uncategorized'),
          `${item.count || 0}`,
          safe(fmtPdfAmount(item.total))
        ]),
        [
          '',
          'Total Expense',
          `${totalExpenseCount}`,
          safe(fmtPdfAmount(totalExpenseAmt))
        ]
      ]
    : [[{
        content: 'No expense records found for the selected period',
        colSpan: 4,
        styles: { halign: 'center', textColor: [100, 116, 139], fontStyle: 'italic', cellPadding: 10 }
      }]];

  doc.autoTable({
    startY: cursorY,
    head: [['#', 'Expense Category', 'Entries', safe('Total Expense (₹)')]],
    body: expenseBody,
    theme: 'grid',
    styles: {
      font: fontName,
      fontSize: tableFontSize,
      cellPadding: 5,
      overflow: 'linebreak',
      textColor: [15, 23, 42],
      lineWidth: 0.6,
      lineColor: [140, 150, 165]
    },
    headStyles: {
      fillColor: [159, 18, 57],
      textColor: [255, 255, 255],
      font: fontName,
      fontStyle: 'bold',
      fontSize: tableHeadFontSize,
      lineWidth: 0.6,
      lineColor: [159, 18, 57]
    },
    columnStyles: {
      0: { cellWidth: 32, halign: 'center' },
      2: { cellWidth: 70, halign: 'center' },
      3: { cellWidth: 140, halign: 'right' }
    },
    didParseCell: (data) => {
      if (expenseCategories.length > 0 && data.section === 'body' && data.row.index === expenseBody.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [255, 241, 242];
        data.cell.styles.textColor = [159, 18, 57];
      }
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    margin: { left: 30, right: 30 },
    didDrawPage: drawPageNumber
  });

  // ── Summary Box ─────────────────────────────────────────────────────────────
  let finalY = doc.lastAutoTable.finalY + 18;

  if (summaryRows && summaryRows.length > 0) {
    const boxW = Math.min(280, pageW - 60);
    const boxX = pageW - 30 - boxW;
    const rowH = 19;
    const boxH = (summaryRows.length * rowH) + 16;

    if (finalY + boxH > pageH - 70) {
      doc.addPage();
      finalY = 40;
    }

    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(boxX, finalY, boxW, boxH, 4, 4, 'FD');

    let sumY = finalY + 16;
    summaryRows.forEach(item => {
      doc.setFont(fontName, item.bold ? 'bold' : 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(
        item.highlight ? 5 : 51,
        item.highlight ? 150 : 65,
        item.highlight ? 105 : 85
      );
      doc.text(safe(item.label || ''), boxX + 12, sumY);
      doc.text(safe(item.value || ''), boxX + boxW - 12, sumY, { align: 'right' });
      sumY += rowH;
    });

    finalY = finalY + boxH + 25;
  }

  // ── Signatures ──────────────────────────────────────────────────────────────
  if (finalY + 50 > pageH - 40) {
    doc.addPage();
    finalY = 60;
  }

  doc.setFont(fontName, 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.line(30, finalY + 30, 180, finalY + 30);
  doc.text('Prepared By (Staff / Admin)', 30, finalY + 45);

  doc.line(pageW - 200, finalY + 30, pageW - 30, finalY + 30);
  doc.text('Approved By (President / Treasurer)', pageW - 200, finalY + 45);

  doc.save(fileName);
};



