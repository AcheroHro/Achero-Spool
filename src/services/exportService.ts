import { DrawingElement, useStore } from '../store/useStore';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const accessoryNames: Record<string, string> = {
  elbow: 'Codo 90°',
  elbow45: 'Codo 45°',
  tee: 'Tee Proceso',
  teered: 'Te Reducción',
  flange: 'Brida SO',
  valve: 'Válvula Esférica',
  reducer: 'Reducción Concéntrica',
  reducexc: 'Reducción Excéntrica'
};

const supportNames: Record<string, string> = {
  fixed: 'Soporte Fijo',
  sliding: 'Soporte Deslizante',
  guide: 'Soporte Guía'
};

export const exportToPDF = (
  elements: DrawingElement[],
  spoolName: string,
  projectName: string,
  userName: string = ''
) => {
  const { setIsExporting, theme } = useStore.getState();
  
  // 1. Hide guidelines and selection boxes first
  setIsExporting(true);

  // 2. Wait 100ms for React/Konva to re-render without highlights/guidelines
  setTimeout(() => {
    // 3. Grab the active canvas layers and merge them onto an offscreen canvas
    const container = document.querySelector('.konvajs-content');
    const canvases = container?.querySelectorAll('canvas');
    if (!canvases || canvases.length === 0) {
      alert('No se encontró el contenido del dibujo para exportar.');
      setIsExporting(false);
      return;
    }

    const firstCanvas = canvases[0];
    const offscreen = document.createElement('canvas');
    offscreen.width = firstCanvas.width;
    offscreen.height = firstCanvas.height;
    const ctx = offscreen.getContext('2d');
    if (!ctx) {
      setIsExporting(false);
      return;
    }

    // Background color based on theme
    ctx.fillStyle = theme === 'dark' ? '#0a0b0d' : '#ffffff';
    ctx.fillRect(0, 0, offscreen.width, offscreen.height);

    canvases.forEach(canvas => {
      ctx.drawImage(canvas, 0, 0);
    });

    const canvasImgData = offscreen.toDataURL('image/png');

    // 4. Create jsPDF doc
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4'
    });

    // ── Page geometry (landscape A4 = 297 × 210 mm) ───────────────────────────
    const areaX = 8;
    const areaY = 8;
    const areaW = 206;
    const areaH = 194;

    // ── Calculate Image Scale and Centering ──────────────────────────────────
    const canvasW = offscreen.width;
    const canvasH = offscreen.height;
    const aspect = canvasW / canvasH;

    let imgW = areaW;
    let imgH = areaW / aspect;

    if (imgH > areaH) {
      imgH = areaH;
      imgW = areaH * aspect;
    }

    const imgX = areaX + (areaW - imgW) / 2;
    const imgY = areaY + (areaH - imgH) / 2;

    // ── Collect BOM data ───────────────────────────────────────────────────────
    const pipeStats: string[][] = [];
    const pipeDetailRows: string[][] = [];
    const accessoryStats: string[][] = [];
    const supportStats: string[][] = [];

    const pipesByDiameter: Record<number, { total: number; count: number }> = {};
    const pipeCountByDiameter: Record<number, number> = {};
    const accessories: Record<string, Record<number, number>> = {};
    const supports: Record<string, Record<number, number>> = {};

    elements.forEach((el) => {
      const diameter = el.diameter || 2;
      if (el.type === 'pipe') {
        if (!pipesByDiameter[diameter]) pipesByDiameter[diameter] = { total: 0, count: 0 };

        let lengthMm = (el.length || 0) * 50;
        if (el.customLabels?.main) {
          const parsed = parseFloat(el.customLabels.main);
          if (!isNaN(parsed) && parsed > 0) lengthMm = parsed;
        }
        pipesByDiameter[diameter].total += lengthMm;
        pipesByDiameter[diameter].count += 1;
        pipeCountByDiameter[diameter] = (pipeCountByDiameter[diameter] || 0) + 1;
        pipeDetailRows.push([
          `Niple #${pipeCountByDiameter[diameter]}`,
          `Ø ${diameter}"`,
          `${lengthMm.toFixed(0)} mm`
        ]);
      } else if (el.type === 'accessory' && el.accessoryType) {
        if (!accessories[el.accessoryType]) accessories[el.accessoryType] = {};
        accessories[el.accessoryType][diameter] = (accessories[el.accessoryType][diameter] || 0) + 1;
      } else if (el.type === 'support' && el.supportType) {
        if (!supports[el.supportType]) supports[el.supportType] = {};
        supports[el.supportType][diameter] = (supports[el.supportType][diameter] || 0) + 1;
      }
    });

    Object.entries(pipesByDiameter).forEach(([diameter, data]) => {
      pipeStats.push([`Cañería Ø ${diameter}"`, `${data.count} uds`, `${data.total.toFixed(0)} mm`]);
    });
    Object.entries(accessories).forEach(([type, diameters]) => {
      Object.entries(diameters).forEach(([diameter, count]) => {
        accessoryStats.push([`${accessoryNames[type] || type} Ø ${diameter}"`, `${count} uds`, '-']);
      });
    });
    Object.entries(supports).forEach(([type, diameters]) => {
      Object.entries(diameters).forEach(([diameter, count]) => {
        supportStats.push([`${supportNames[type] || type} Ø ${diameter}"`, `${count} uds`, '-']);
      });
    });

    const summaryBOMRows = [...pipeStats, ...accessoryStats, ...supportStats];
    const totalPages = 1;

    // ── Helper to draw Sheet Frame and Cajetín ────────────────────────────────
    const drawSheetTemplate = (pageNum: number) => {
      // Outer border frame (8mm margin)
      doc.setDrawColor(80);
      doc.setLineWidth(0.3);
      doc.rect(8, 8, 281, 194); // boundary coordinates: (8, 8) to (289, 202)

      // Vertical line separating drawing/data area and info/BOM panel
      doc.line(214, 8, 214, 202);

      // Title Block (Cajetín) outer boundaries: (214, 162) to (289, 202)
      doc.line(214, 162, 289, 162);

      // Horizontal title block subdivisions
      doc.setLineWidth(0.15);
      doc.line(214, 170, 289, 170); // logo header row
      doc.line(214, 179, 289, 179); // project row
      doc.line(214, 188, 289, 188); // spool row
      doc.line(214, 195, 289, 195); // date & scale row
      
      // Vertical subdivision line for date/scale and designer/revision rows
      doc.line(251.5, 188, 251.5, 202);

      // Modern aesthetic blue rectangle at top-left of Cajetín
      doc.setFillColor(41, 128, 185);
      doc.rect(214, 162.1, 2, 7.8, 'F');

      // Title block Text Branded Header
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(41, 128, 185);
      doc.text('ACHERO SPOOL', 218, 167.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(120);
      doc.text('PLANO UNIFILAR', 260, 167);

      // Project Row Info
      doc.setFontSize(4.5);
      doc.setTextColor(140);
      doc.text('PROYECTO:', 216, 173);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(40);
      const truncatedProject = doc.splitTextToSize(projectName, 71);
      doc.text(truncatedProject, 216, 176.5);

      // Spool Row Info
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.5);
      doc.setTextColor(140);
      doc.text('SPOOL / DIBUJO:', 216, 182);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(40);
      const truncatedSpool = doc.splitTextToSize(spoolName, 71);
      doc.text(truncatedSpool, 216, 185.5);

      // Date
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.5);
      doc.setTextColor(140);
      doc.text('FECHA:', 216, 191);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(40);
      doc.text(new Date().toLocaleDateString('es-AR'), 216, 194);

      // Scale
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.5);
      doc.setTextColor(140);
      doc.text('ESCALA:', 253.5, 191);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(40);
      doc.text('IND.', 253.5, 194); // custom screen-adjusted scale indicated in the drawing

      // Designer (Operator)
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.5);
      doc.setTextColor(140);
      doc.text('DISEÑÓ:', 216, 198);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(40);
      const truncatedUser = userName.length > 25 ? userName.slice(0, 22) + '...' : userName;
      doc.text(truncatedUser || 'OPERADOR', 216, 201);

      // Revision / Sheet Number
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.5);
      doc.setTextColor(140);
      doc.text('HOJA / REV:', 253.5, 198);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(40);
      doc.text(`${pageNum} de ${totalPages} (R0)`, 253.5, 201);
    };

    // Draw the sheet layout template for Page 1
    drawSheetTemplate(1);

    // Render the high-definition canvas image inside the drawing area of the PDF sheet
    doc.addImage(canvasImgData, 'PNG', imgX, imgY, imgW, imgH);

    // Render the Summary BOM Table in the right panel on Page 1
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(50);
    doc.text('LISTADO DE MATERIALES (BOM)', 215, 12);

    autoTable(doc, {
      startY: 14,
      margin: { left: 215, right: 9 },
      tableWidth: 73,
      head: [['Descripción / Item', 'Cant.', 'L. Total']],
      body: summaryBOMRows,
      theme: 'grid',
      headStyles: { fillColor: [41, 128, 185], textColor: 255, fontSize: 6, cellPadding: 1 },
      styles: { fontSize: 5.5, cellPadding: 0.8, font: 'helvetica' },
      columnStyles: {
        0: { cellWidth: 38 },
        1: { cellWidth: 15, halign: 'center' },
        2: { cellWidth: 20, halign: 'right' }
      }
    });

    // Render the Detailed Niple table right below the Summary BOM table if it exists
    if (pipeDetailRows.length > 0) {
      const summaryTable = (doc as any).lastAutoTable;
      const nextY = summaryTable ? summaryTable.finalY : 14;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(50);
      doc.text('DETALLE DE NIPLES (CORTE)', 215, nextY + 6);

      autoTable(doc, {
        startY: nextY + 8,
        margin: { left: 215, right: 9 },
        tableWidth: 73,
        head: [['Niple', 'Ø', 'Medida']],
        body: pipeDetailRows,
        theme: 'grid',
        headStyles: { fillColor: [22, 163, 74], textColor: 255, fontSize: 6, cellPadding: 1 },
        styles: { fontSize: 5.5, cellPadding: 0.8, font: 'helvetica' },
        columnStyles: {
          0: { cellWidth: 25 },
          1: { cellWidth: 15, halign: 'center' },
          2: { cellWidth: 33, halign: 'right' }
        }
      });
    }

    const safeFilename = `${projectName}_${spoolName}`.replace(/[<>:"/\\|?*]/g, '_');
    doc.save(`${safeFilename}.pdf`);

    // Reset exporting state to show guides again
    setIsExporting(false);
  }, 100);
};

export const exportToDXF = (elements: DrawingElement[], spoolName: string) => {
  let dxf = `0\nSECTION\n2\nHEADER\n0\nENDSEC\n`;
  dxf += `0\nSECTION\n2\nTABLES\n0\nENDSEC\n`;
  dxf += `0\nSECTION\n2\nBLOCKS\n0\nENDSEC\n`;
  dxf += `0\nSECTION\n2\nENTITIES\n`;

  elements.forEach(el => {
    if (el.type === 'pipe' && el.points) {
      dxf += `0\nLINE\n8\nPIPES\n`;
      dxf += `10\n${el.points[0]}\n20\n${-el.points[1]}\n30\n0.0\n`;
      dxf += `11\n${el.points[2]}\n21\n${-el.points[3]}\n31\n0.0\n`;
    } else if (el.type === 'accessory' && el.position) {
      dxf += `0\nCIRCLE\n8\nFITTINGS\n`;
      dxf += `10\n${el.position.x}\n20\n${-el.position.y}\n30\n0.0\n40\n10.0\n`;
    }
  });

  dxf += `0\nENDSEC\n0\nEOF\n`;

  const blob = new Blob([dxf], { type: 'application/dxf' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${spoolName}.dxf`;
  link.click();
};

export const exportToPNG = (spoolName: string, projectName: string): void => {
  const { setIsExporting, theme } = useStore.getState();

  setIsExporting(true);

  setTimeout(() => {
    const container = document.querySelector('.konvajs-content');
    const canvases = container?.querySelectorAll('canvas');
    if (!canvases || canvases.length === 0) {
      alert('No se encontró el contenido del dibujo para exportar.');
      setIsExporting(false);
      return;
    }

    const firstCanvas = canvases[0];
    const offscreen = document.createElement('canvas');
    offscreen.width  = firstCanvas.width;
    offscreen.height = firstCanvas.height;
    const ctx = offscreen.getContext('2d');
    if (!ctx) { setIsExporting(false); return; }

    ctx.fillStyle = theme === 'dark' ? '#0a0b0d' : '#ffffff';
    ctx.fillRect(0, 0, offscreen.width, offscreen.height);

    canvases.forEach(canvas => { ctx.drawImage(canvas, 0, 0); });

    const safeFilename = `${projectName}_${spoolName}`.replace(/[<>:"/\\|?*]/g, '_');
    offscreen.toBlob((blob) => {
      setIsExporting(false);
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${safeFilename}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }, 'image/png');
  }, 50);
};
