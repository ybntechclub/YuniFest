import { jsPDF } from 'jspdf';
import autoTable, { UserOptions } from 'jspdf-autotable';
import { EventItem, RegistrationRecord } from '../types/database';
import { extractRegistrationEvents } from './registrationStore';

export interface PdfExportOptions {
  records: RegistrationRecord[];
  events: EventItem[];
  title: string;
  subtitle?: string;
  filename: string;
  includeAttendanceColumn?: boolean;
}

export interface GamingExportInfo {
  teamName: string;
  gameName: string;
  playersText: string;
  formatted: string;
}

/**
 * Extracts Gaming Team Name, Game Name (BGMI / Free Fire Max), IGN, and Character UID(s).
 */
export function extractGamingExportDetails(
  r: RegistrationRecord,
  events: EventItem[]
): GamingExportInfo | null {
  const evSummary = extractRegistrationEvents(r, events);
  const sp = r.event_specific_data || {};
  const rawSquad = (sp.squadMembers || r.gaming_squad_members || []) as Array<{
    name?: string;
    ign?: string;
    uid?: string;
  }>;
  const validSquad = Array.isArray(rawSquad)
    ? rawSquad.filter((m) => m && (m.name?.trim() || m.ign?.trim() || m.uid?.trim()))
    : [];

  const isGaming = Boolean(
    evSummary.day1Event?.slug?.toLowerCase().includes('gaming') ||
      evSummary.day1Event?.name?.toLowerCase().includes('gaming') ||
      r.event_id === 'evt-gaming-tournament' ||
      r.event_name?.toLowerCase().includes('gaming') ||
      sp.gameChoice ||
      sp.gameId ||
      sp.gameIgn ||
      validSquad.length > 0
  );

  if (!isGaming) return null;

  const teamName = (r.team_name || sp.gamingTeamName || 'Unnamed Squad').trim();
  const gameName = (
    sp.gameChoice ||
    (r.event_name?.toLowerCase().includes('free fire') ? 'Free Fire Max' : 'BGMI (Battlegrounds Mobile)')
  ).trim();

  const isFullSquadBundle =
    validSquad.length > 1 ||
    r.participant_type === 'outside_student' ||
    sp.gamingFormat === 'visitor_full_squad';

  let playersText = '';
  if (isFullSquadBundle && validSquad.length > 0) {
    playersText = validSquad
      .map(
        (m, idx) =>
          `${idx + 1}. ${m.name?.trim() || `Player ${idx + 1}`} (IGN: ${m.ign?.trim() || 'N/A'} | UID: ${m.uid?.trim() || 'N/A'})`
      )
      .join('\n');
  } else {
    const ign = (sp.gameIgn || validSquad[0]?.ign || 'N/A').trim();
    const uid = (sp.gameId || validSquad[0]?.uid || 'N/A').trim();
    playersText = `IGN: ${ign} | UID: ${uid}`;
  }

  return {
    teamName,
    gameName,
    playersText,
    formatted: `${gameName}\n${playersText}`,
  };
}

export interface GroupExportInfo {
  teamLabel: string;
  categoryLabel: string;
  membersText: string;
  formatted: string;
}

export interface ExportExtraDetailsSummary {
  hasGamingRecords: boolean;
  hasGroupRecords: boolean;
  hasExtraColumn: boolean;
  columnHeader: string;
  rows: Array<{
    gamingInfo: GamingExportInfo | null;
    groupInfo: GroupExportInfo | null;
    resolvedTeamName: string;
    extraCellText: string;
  }>;
}

const GROUP_CATEGORY_REGEX = /^(duo|group|multi|team)\b|\b(team|group|stall|duo|multi)\b/i;
const GAMING_SQUAD_DETAILS_REGEX = /\(IGN:[^)]*\|\s*UID:/i;

function dedupeNonEmpty(items: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const trimmed = (item || '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/**
 * Extracts Group / Team / Project / Partner details for non-gaming events
 * (Model Representation, Poster Making, Dance, Singing, Treasure Hunt, Quiz, Food Stall, Face Art, etc.).
 * Returns null if the registration has no group/team data.
 */
export function extractGroupExportDetails(
  r: RegistrationRecord,
  events: EventItem[]
): GroupExportInfo | null {
  const sp = (r.event_specific_data || {}) as Record<string, any>;
  const gamingInfo = extractGamingExportDetails(r, events);
  const evSummary = extractRegistrationEvents(r, events);

  const hasNonGamingEvent = evSummary.selectedEvents.some(
    (ev) => !ev.slug?.toLowerCase().includes('gaming') && ev.id !== 'evt-gaming-tournament'
  );

  const rawCategory = (r.participation_category || '').trim();
  const isGamingCategory = /squad/i.test(rawCategory);
  const isGroupCategory = !isGamingCategory && GROUP_CATEGORY_REGEX.test(rawCategory);

  const quizTeam = (sp.quizTeamName || '').trim();
  const foodStallDept = (sp.foodStallDepartment || '').trim();
  const iksProjectTitle = (sp.iksProjectTitle || '').trim();

  const rawTeamName = (r.team_name || '').trim();
  const nonGamingTeamFromRoot =
    rawTeamName &&
    (!gamingInfo || (hasNonGamingEvent && rawTeamName.toLowerCase() !== gamingInfo.teamName.toLowerCase()))
      ? rawTeamName
      : '';

  const teamNames = dedupeNonEmpty([
    nonGamingTeamFromRoot,
    iksProjectTitle,
    quizTeam,
    foodStallDept,
  ]);

  const rawTeamDetails = (r.team_details || '').trim();
  const safeRootDetails =
    rawTeamDetails && !(gamingInfo && GAMING_SQUAD_DETAILS_REGEX.test(rawTeamDetails))
      ? rawTeamDetails
      : '';

  const partnerName = (sp.modelPartnerName || '').trim();
  const memberEntries = dedupeNonEmpty([
    safeRootDetails,
    sp.iksTeamMembers,
    sp.quizTeamMembers,
    sp.teamMembers,
    sp.groupMembers,
    partnerName && safeRootDetails.toLowerCase() !== partnerName.toLowerCase()
      ? `Model / Canvas Partner: ${partnerName}`
      : '',
  ]);

  if (teamNames.length === 0 && memberEntries.length === 0 && !isGroupCategory) {
    return null;
  }

  const lines: string[] = [];
  if (teamNames.length > 0) {
    lines.push(`Team / Title: ${teamNames.join(' | ')}`);
  }
  if (isGroupCategory && rawCategory) {
    lines.push(`Category: ${rawCategory}`);
  }
  const iksFmt = (sp.iksFormat || r.iks_presentation_format || '').trim();
  if (iksFmt) {
    lines.push(`Format: ${iksFmt}`);
  }
  const stallConcept = (sp.foodStallConcept || '').trim();
  if (stallConcept) {
    lines.push(`Concept: ${stallConcept}`);
  }
  const faceArtCat = (sp.faceArtCategory || r.face_art_category || '').trim();
  if (faceArtCat && !teamNames.some((t) => t.toLowerCase() === faceArtCat.toLowerCase())) {
    lines.push(`Style: ${faceArtCat}`);
  }
  const runwayTheme = (sp.rampWalkTheme || r.ramp_walk_theme || '').trim();
  if (runwayTheme) {
    lines.push(`Theme: ${runwayTheme}`);
  }
  if (memberEntries.length > 0) {
    const joinedMembers = memberEntries.join('\n');
    lines.push(
      partnerName && memberEntries.length === 1 && memberEntries[0].startsWith('Model / Canvas Partner:')
        ? joinedMembers
        : `Members:\n${joinedMembers}`
    );
  }

  return {
    teamLabel: teamNames[0] || rawCategory || 'Group Entry',
    categoryLabel: rawCategory,
    membersText: memberEntries.join('\n'),
    formatted: lines.join('\n'),
  };
}

/**
 * Computes whether the exported dataset requires an extra details column
 * for Gaming Esports and/or Group/Team events (shown only when such records exist).
 */
export function buildExportExtraDetails(
  records: RegistrationRecord[],
  events: EventItem[]
): ExportExtraDetailsSummary {
  const rows = records.map((r) => {
    const sp = (r.event_specific_data || {}) as Record<string, any>;
    const gamingInfo = extractGamingExportDetails(r, events);
    const groupInfo = extractGroupExportDetails(r, events);
    const resolvedTeamName = (
      gamingInfo?.teamName ||
      r.team_name ||
      sp.quizTeamName ||
      sp.foodStallDepartment ||
      sp.iksProjectTitle ||
      ''
    ).trim();

    let extraCellText = '-';
    if (gamingInfo && groupInfo) {
      extraCellText = `[GAMING]\n${gamingInfo.formatted}\n\n[GROUP / EVENT]\n${groupInfo.formatted}`;
    } else if (gamingInfo) {
      extraCellText = gamingInfo.formatted;
    } else if (groupInfo) {
      extraCellText = groupInfo.formatted;
    }

    return { gamingInfo, groupInfo, resolvedTeamName, extraCellText };
  });

  const hasGamingRecords = rows.some((row) => Boolean(row.gamingInfo));
  const hasGroupRecords = rows.some((row) => Boolean(row.groupInfo));
  const hasExtraColumn = hasGamingRecords || hasGroupRecords;

  const columnHeader =
    hasGamingRecords && hasGroupRecords
      ? 'Group / Game Details'
      : hasGamingRecords
      ? 'Game & UID / IGN'
      : hasGroupRecords
      ? 'Group / Team Details'
      : '';

  return {
    hasGamingRecords,
    hasGroupRecords,
    hasExtraColumn,
    columnHeader,
    rows,
  };
}

/**
 * Generates and downloads a formatted A4 landscape PDF table of registrations
 * (excluding Fee, UTR/Ref, and Verification Status; conditionally showing Gaming & Group/Team details).
 */
export function exportRegistrationsTableToPDF({
  records,
  events,
  title,
  subtitle,
  filename,
  includeAttendanceColumn = false,
}: PdfExportOptions): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 22, 'F');

  doc.setTextColor(204, 255, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('YUNIFEST 2026 — YBN UNIVERSITY, RANCHI', 12, 9);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.text(title, 12, 16.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  const generatedStamp = new Date().toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  doc.text(`Generated: ${generatedStamp}`, 285, 9, { align: 'right' });
  doc.text(`Total Participants: ${records.length}`, 285, 16.5, { align: 'right' });

  let startY = 27;
  if (subtitle) {
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(subtitle, 12, 26);
    startY = 30;
  }

  const extraSummary = buildExportExtraDetails(records, events);

  const headRow = [
    '#',
    'Reg Code',
    'Student Name',
    'Roll / ID',
    'Department / Course',
    'Institution',
    'Mobile',
    'Event(s)',
    'Team / Category',
  ];
  if (extraSummary.hasExtraColumn) {
    headRow.push(extraSummary.columnHeader);
  }
  if (includeAttendanceColumn) {
    headRow.push('Sign / Attend');
  }

  const bodyRows = records.map((r, idx) => {
    const evSummary = extractRegistrationEvents(r, events);
    const deptCourse = [r.department, r.course].filter(Boolean).join(' / ') || 'N/A';
    const extraRow = extraSummary.rows[idx];
    const teamCat =
      [extraRow.resolvedTeamName, r.participation_category].filter(Boolean).join(' | ') ||
      'Individual';

    const row: string[] = [
      String(idx + 1),
      r.registration_code || '',
      r.full_name || '',
      r.student_id_number || '',
      deptCourse,
      r.institution_name || '',
      r.mobile || '',
      evSummary.summaryText,
      teamCat,
    ];

    if (extraSummary.hasExtraColumn) {
      row.push(extraRow.extraCellText);
    }
    if (includeAttendanceColumn) {
      row.push('');
    }
    return row;
  });

  const colWidths: UserOptions['columnStyles'] = extraSummary.hasExtraColumn
    ? includeAttendanceColumn
      ? {
          0: { cellWidth: 8, halign: 'center' as const },
          1: { cellWidth: 22, fontStyle: 'bold' as const },
          2: { cellWidth: 24, fontStyle: 'bold' as const },
          3: { cellWidth: 20 },
          4: { cellWidth: 24 },
          5: { cellWidth: 22 },
          6: { cellWidth: 18 },
          7: { cellWidth: 32 },
          8: { cellWidth: 22 },
          9: { cellWidth: 66 },
          10: { cellWidth: 19 },
        }
      : {
          0: { cellWidth: 8, halign: 'center' as const },
          1: { cellWidth: 23, fontStyle: 'bold' as const },
          2: { cellWidth: 26, fontStyle: 'bold' as const },
          3: { cellWidth: 21 },
          4: { cellWidth: 26 },
          5: { cellWidth: 24 },
          6: { cellWidth: 19 },
          7: { cellWidth: 36 },
          8: { cellWidth: 24 },
          9: { cellWidth: 70 },
        }
    : includeAttendanceColumn
    ? {
        0: { cellWidth: 9, halign: 'center' as const },
        1: { cellWidth: 25, fontStyle: 'bold' as const },
        2: { cellWidth: 31, fontStyle: 'bold' as const },
        3: { cellWidth: 24 },
        4: { cellWidth: 32 },
        5: { cellWidth: 29 },
        6: { cellWidth: 21 },
        7: { cellWidth: 50 },
        8: { cellWidth: 34 },
        9: { cellWidth: 22 },
      }
    : {
        0: { cellWidth: 9, halign: 'center' as const },
        1: { cellWidth: 26, fontStyle: 'bold' as const },
        2: { cellWidth: 33, fontStyle: 'bold' as const },
        3: { cellWidth: 25 },
        4: { cellWidth: 35 },
        5: { cellWidth: 32 },
        6: { cellWidth: 22 },
        7: { cellWidth: 57 },
        8: { cellWidth: 38 },
      };

  autoTable(doc, {
    startY,
    head: [headRow],
    body: bodyRows,
    margin: { left: 10, right: 10, bottom: 14 },
    theme: 'grid',
    styles: {
      fontSize: 7.2,
      cellPadding: 1.8,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: colWidths,
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text('YUNIFEST 2026 — Official Event Registration Report', 10, pageHeight - 6);
      doc.text(`Page ${data.pageNumber} of ${pageCount}`, 287, pageHeight - 6, {
        align: 'right',
      });
    },
  });

  const safeFilename = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  doc.save(safeFilename);
}
