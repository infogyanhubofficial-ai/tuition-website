import React, { useId } from 'react';

type SubjectKind = 'cad' | 'gis' | 'structural' | 'bim' | 'estimation' | 'general';

function detectSubject(title?: string | null, category?: string | null): SubjectKind {
  const text = `${title || ''} ${category || ''}`.toLowerCase();
  if (/autocad|drafting|sketchup|enscape|visualization/.test(text)) return 'cad';
  if (/gis|qgis|arcgis|mapping|survey|geomatics/.test(text)) return 'gis';
  if (/etabs|safe|rcdc|structural|earthquake|concrete|bridge|steel/.test(text)) return 'structural';
  if (/revit|bim|architecture|architectural/.test(text)) return 'bim';
  if (/estimation|costing|billing|valuation|contract|e-bidding|procurement/.test(text)) return 'estimation';
  return 'general';
}

export function CourseIllustration({
  title,
  category,
  courseCode,
  className = '',
}: {
  title?: string | null;
  category?: string | null;
  courseCode?: string | null;
  className?: string;
}) {
  const kind = detectSubject(title, category);
  const uid = useId().replace(/:/g, '');
  const patternId = `grid-${kind}-${uid}`;

  return (
    <div
      aria-hidden="true"
      className={`relative w-full h-full bg-[#EEF4FD] overflow-hidden flex items-center justify-center ${className}`}
    >
      <svg
        viewBox="0 0 400 225"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
      >
        <defs>
          <pattern id={patternId} width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#12326B" strokeOpacity="0.08" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="400" height="225" fill="#EEF4FD" />
        <rect width="400" height="225" fill={`url(#${patternId})`} />

        {/* Engineering registration marks */}
        <path d="M18 28 V18 H28" stroke="#F26B1D" strokeWidth="2" />
        <path d="M372 18 H382 V28" stroke="#12326B" strokeOpacity="0.3" strokeWidth="1.5" />
        <path d="M18 197 V207 H28" stroke="#12326B" strokeOpacity="0.3" strokeWidth="1.5" />
        <path d="M372 207 H382 V197" stroke="#F26B1D" strokeWidth="2" />

        {kind === 'cad' && (
          <g stroke="#12326B" strokeWidth="1.6">
            <rect x="92" y="48" width="216" height="126" fill="#FFFFFF" fillOpacity="0.85" />
            <line x1="92" y1="112" x2="220" y2="112" />
            <line x1="220" y1="48" x2="220" y2="174" />
            <path d="M220 112 A28 28 0 0 1 248 140" stroke="#F26B1D" strokeDasharray="3 3" />
            <line x1="92" y1="34" x2="308" y2="34" strokeOpacity="0.45" strokeWidth="1" />
            <line x1="92" y1="30" x2="92" y2="38" stroke="#F26B1D" />
            <line x1="308" y1="30" x2="308" y2="38" stroke="#F26B1D" />
            <rect x="114" y="66" width="44" height="28" strokeOpacity="0.5" />
            <rect x="242" y="66" width="46" height="32" strokeOpacity="0.5" />
          </g>
        )}

        {kind === 'gis' && (
          <g stroke="#12326B" strokeWidth="1.5" fill="none">
            <path d="M60 155 C120 120, 175 170, 245 128 C290 100, 325 120, 350 90" strokeOpacity="0.35" />
            <path d="M60 125 C125 90, 185 135, 250 96 C295 68, 325 88, 350 62" strokeOpacity="0.55" />
            <path d="M85 178 C150 148, 210 184, 285 142 C320 124, 340 132, 355 118" strokeOpacity="0.3" />
            <polygon points="150,78 232,68 258,128 178,152 132,118" fill="#FFFFFF" fillOpacity="0.75" stroke="#12326B" strokeWidth="1.8" />
            <circle cx="196" cy="108" r="6" fill="#F26B1D" stroke="#FFFFFF" strokeWidth="2" />
            <circle cx="196" cy="108" r="16" stroke="#F26B1D" strokeOpacity="0.5" strokeDasharray="3 3" />
          </g>
        )}

        {kind === 'structural' && (
          <g stroke="#12326B" strokeWidth="1.6">
            <line x1="76" y1="176" x2="324" y2="176" strokeWidth="2" />
            <rect x="112" y="54" width="176" height="122" fill="#FFFFFF" fillOpacity="0.8" />
            <line x1="170" y1="54" x2="170" y2="176" />
            <line x1="230" y1="54" x2="230" y2="176" />
            <line x1="112" y1="95" x2="288" y2="95" />
            <line x1="112" y1="136" x2="288" y2="136" />
            <line x1="112" y1="95" x2="170" y2="54" stroke="#F26B1D" strokeOpacity="0.85" />
            <line x1="230" y1="136" x2="288" y2="95" stroke="#F26B1D" strokeOpacity="0.85" />
            <circle cx="112" cy="54" r="3.5" fill="#F26B1D" stroke="none" />
            <circle cx="170" cy="54" r="3.5" fill="#12326B" stroke="none" />
            <circle cx="230" cy="54" r="3.5" fill="#12326B" stroke="none" />
            <circle cx="288" cy="54" r="3.5" fill="#F26B1D" stroke="none" />
          </g>
        )}

        {kind === 'bim' && (
          <g stroke="#12326B" strokeWidth="1.6" strokeLinejoin="round">
            <polygon points="200,44 292,88 200,132 108,88" fill="#FFFFFF" fillOpacity="0.88" />
            <polygon points="108,88 200,132 200,184 108,140" fill="#DCE8FA" fillOpacity="0.8" />
            <polygon points="292,88 200,132 200,184 292,140" fill="#FFFFFF" fillOpacity="0.65" />
            <polyline points="145,106 200,132 255,106" stroke="#F26B1D" strokeWidth="2" />
            <line x1="200" y1="44" x2="200" y2="184" strokeOpacity="0.35" strokeDasharray="3 3" />
          </g>
        )}

        {kind === 'estimation' && (
          <g stroke="#12326B" strokeWidth="1.5">
            <rect x="96" y="44" width="208" height="136" rx="6" fill="#FFFFFF" fillOpacity="0.9" />
            <line x1="96" y1="74" x2="304" y2="74" />
            <line x1="96" y1="104" x2="304" y2="104" strokeOpacity="0.3" />
            <line x1="96" y1="134" x2="304" y2="134" strokeOpacity="0.3" />
            <line x1="224" y1="44" x2="224" y2="180" strokeOpacity="0.3" />
            <rect x="112" y="54" width="68" height="10" rx="2" fill="#12326B" fillOpacity="0.2" stroke="none" />
            <rect x="242" y="54" width="44" height="10" rx="2" fill="#F26B1D" fillOpacity="0.85" stroke="none" />
            <rect x="112" y="84" width="84" height="8" rx="2" fill="#12326B" fillOpacity="0.15" stroke="none" />
            <rect x="112" y="114" width="72" height="8" rx="2" fill="#12326B" fillOpacity="0.15" stroke="none" />
            <rect x="112" y="144" width="92" height="8" rx="2" fill="#12326B" fillOpacity="0.15" stroke="none" />
          </g>
        )}

        {kind === 'general' && (
          <g stroke="#12326B" strokeWidth="1.6">
            <rect x="104" y="52" width="192" height="120" rx="4" fill="#FFFFFF" fillOpacity="0.85" />
            <circle cx="200" cy="112" r="34" strokeOpacity="0.4" />
            <line x1="152" y1="112" x2="248" y2="112" strokeOpacity="0.4" />
            <line x1="200" y1="68" x2="200" y2="156" strokeOpacity="0.4" />
            <circle cx="200" cy="112" r="5" fill="#F26B1D" stroke="none" />
          </g>
        )}

        {courseCode && (
          <text
            x="32"
            y="204"
            fill="#12326B"
            fillOpacity="0.82"
            fontSize="11"
            fontFamily="monospace"
            fontWeight="600"
          >
            {courseCode}
          </text>
        )}
      </svg>
    </div>
  );
}
