import React from 'react';
import type { BuiltItemType } from '../sim/types';

interface BuildItemThumbnailProps {
  type: BuiltItemType;
}

export const BuildItemThumbnail: React.FC<BuildItemThumbnailProps> = ({ type }) => {
  switch (type) {
    case 'bench':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="43" rx="22" ry="5" fill="#d9c6a5" opacity="0.55" />
          {/* Legs */}
          <rect x="15" y="29" width="3" height="12" rx="1" fill="#4a3525" />
          <rect x="46" y="29" width="3" height="12" rx="1" fill="#4a3525" />
          {/* Backrest */}
          <polygon points="14,16 50,12 50,22 14,26" fill="#d98a42" stroke="#4a3525" strokeWidth="1.8" strokeLinejoin="round" />
          <line x1="15" y1="21" x2="49" y2="17" stroke="#f5b878" strokeWidth="1.6" />
          {/* Seat */}
          <polygon points="11,28 47,24 53,29 17,33" fill="#e59e56" stroke="#4a3525" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );

    case 'coffee_stand':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="22" ry="4.5" fill="#d9c6a5" opacity="0.55" />
          {/* Timber Counter */}
          <rect x="16" y="24" width="32" height="19" rx="2" fill="#9c6644" stroke="#4a3525" strokeWidth="1.8" />
          <rect x="14" y="23" width="36" height="4" rx="1.5" fill="#fffdf5" stroke="#4a3525" strokeWidth="1.6" />
          {/* Poles */}
          <rect x="17" y="12" width="2.5" height="12" fill="#4a3525" />
          <rect x="44.5" y="12" width="2.5" height="12" fill="#4a3525" />
          {/* Striped Awning */}
          <polygon points="11,14 53,14 49,6 15,6" fill="#fb7185" stroke="#4a3525" strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="21,14 27,14 27,6 22,6" fill="#fffdf5" />
          <polygon points="35,14 41,14 40,6 35,6" fill="#fffdf5" />
          {/* Cute Espresso Cup */}
          <rect x="28" y="17" width="8" height="6" rx="1.5" fill="#ffbd38" stroke="#4a3525" strokeWidth="1.4" />
          <path d="M30 15 Q31 12 30 10 M34 15 Q35 12 34 10" stroke="#a87c56" strokeWidth="1.3" strokeLinecap="round" fill="none" />
        </svg>
      );

    case 'picnic_table':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="44" rx="23" ry="4.5" fill="#d9c6a5" opacity="0.55" />
          {/* Benches */}
          <polygon points="11,32 53,27 56,31 14,36" fill="#c97b3d" stroke="#4a3525" strokeWidth="1.6" strokeLinejoin="round" />
          {/* Tabletop */}
          <polygon points="14,22 50,18 54,22 18,26" fill="#e59e56" stroke="#4a3525" strokeWidth="1.8" strokeLinejoin="round" />
          {/* A-frame legs */}
          <line x1="21" y1="25" x2="17" y2="41" stroke="#4a3525" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="43" y1="23" x2="47" y2="39" stroke="#4a3525" strokeWidth="2.4" strokeLinecap="round" />
          {/* Cute Sun Umbrella */}
          <line x1="32" y1="8" x2="32" y2="23" stroke="#4a3525" strokeWidth="2" />
          <path d="M16 14 Q32 2 48 14 Z" fill="#38bdf8" stroke="#4a3525" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M25 14 Q32 4 39 14 Z" fill="#fffdf5" stroke="#4a3525" strokeWidth="1.2" />
        </svg>
      );

    case 'birch_tree':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="15" ry="4" fill="#b7d99c" opacity="0.7" />
          <rect x="29.5" y="24" width="5" height="20" rx="2" fill="#f3f4f6" stroke="#4a3525" strokeWidth="1.7" />
          <line x1="30" y1="31" x2="33" y2="31" stroke="#4a3525" strokeWidth="1.5" />
          <line x1="31" y1="37" x2="34" y2="37" stroke="#4a3525" strokeWidth="1.5" />
          <circle cx="24" cy="21" r="10" fill="#7dd35e" stroke="#4a3525" strokeWidth="1.7" />
          <circle cx="38" cy="22" r="9.5" fill="#65c447" stroke="#4a3525" strokeWidth="1.7" />
          <circle cx="32" cy="14" r="11" fill="#8ee36f" stroke="#4a3525" strokeWidth="1.7" />
        </svg>
      );

    case 'pine_tree':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="15" ry="4" fill="#b7d99c" opacity="0.7" />
          <rect x="29" y="34" width="6" height="10" rx="1.5" fill="#7c4d2b" stroke="#4a3525" strokeWidth="1.7" />
          <polygon points="32,16 14,36 50,36" fill="#2d7a4f" stroke="#4a3525" strokeWidth="1.7" strokeLinejoin="round" />
          <polygon points="32,9 18,26 46,26" fill="#3a9661" stroke="#4a3525" strokeWidth="1.7" strokeLinejoin="round" />
          <polygon points="32,4 22,17 42,17" fill="#4ab374" stroke="#4a3525" strokeWidth="1.7" strokeLinejoin="round" />
        </svg>
      );

    case 'flower_bed':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="44" rx="22" ry="4.5" fill="#b7d99c" opacity="0.6" />
          <rect x="13" y="29" width="38" height="13" rx="2.5" fill="#c98548" stroke="#4a3525" strokeWidth="1.8" />
          <ellipse cx="32" cy="28" rx="18" ry="6" fill="#4ade80" stroke="#4a3525" strokeWidth="1.6" />
          {/* Cute blossoms */}
          <circle cx="21" cy="24" r="4" fill="#fb7185" stroke="#4a3525" strokeWidth="1.4" />
          <circle cx="21" cy="24" r="1.4" fill="#fde047" />
          <circle cx="32" cy="21" r="4.5" fill="#fbbf24" stroke="#4a3525" strokeWidth="1.4" />
          <circle cx="32" cy="21" r="1.5" fill="#fffdf5" />
          <circle cx="43" cy="24" r="4" fill="#c084fc" stroke="#4a3525" strokeWidth="1.4" />
          <circle cx="43" cy="24" r="1.4" fill="#fde047" />
        </svg>
      );

    case 'bus_shelter':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="22" ry="4.5" fill="#cbd5e1" opacity="0.65" />
          <rect x="15" y="14" width="34" height="27" rx="1.5" fill="#bae6fd" stroke="#4a3525" strokeWidth="1.7" />
          <rect x="12" y="10" width="40" height="5" rx="2" fill="#38bdf8" stroke="#4a3525" strokeWidth="1.8" />
          <rect x="20" y="30" width="20" height="4" rx="1" fill="#f59e0b" stroke="#4a3525" strokeWidth="1.4" />
          <circle cx="51" cy="18" r="4.5" fill="#ffbd38" stroke="#4a3525" strokeWidth="1.5" />
          <line x1="51" y1="22.5" x2="51" y2="42" stroke="#4a3525" strokeWidth="2" />
        </svg>
      );

    case 'gazebo':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="23" ry="4.5" fill="#d9c6a5" opacity="0.6" />
          <polygon points="14,40 50,40 54,44 10,44" fill="#d9a56c" stroke="#4a3525" strokeWidth="1.6" strokeLinejoin="round" />
          <rect x="18" y="20" width="3" height="20" fill="#8b5a2b" stroke="#4a3525" strokeWidth="1.3" />
          <rect x="43" y="20" width="3" height="20" fill="#8b5a2b" stroke="#4a3525" strokeWidth="1.3" />
          <rect x="30.5" y="22" width="3" height="18" fill="#8b5a2b" stroke="#4a3525" strokeWidth="1.3" />
          <polygon points="32,5 10,21 54,21" fill="#fb7185" stroke="#4a3525" strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="32" cy="5" r="2.2" fill="#ffbd38" stroke="#4a3525" strokeWidth="1.3" />
        </svg>
      );

    case 'bike_rack':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="44" rx="22" ry="4.5" fill="#cbd5e1" opacity="0.65" />
          <rect x="12" y="37" width="40" height="4" rx="1.5" fill="#94a3b8" stroke="#4a3525" strokeWidth="1.6" />
          <circle cx="20" cy="33" r="6" fill="none" stroke="#4a3525" strokeWidth="2.2" />
          <circle cx="31" cy="33" r="6" fill="none" stroke="#4a3525" strokeWidth="2.2" />
          <path d="M20 33 L25 22 L31 33 M23 22 L28 22" fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="43" cy="33" r="6" fill="none" stroke="#4a3525" strokeWidth="2.2" />
          <path d="M38 22 L43 33 L48 24" fill="none" stroke="#fb7185" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'bbq_grill':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="16" ry="4" fill="#d9c6a5" opacity="0.6" />
          <line x1="25" y1="29" x2="21" y2="43" stroke="#4a3525" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="39" y1="29" x2="43" y2="43" stroke="#4a3525" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M18 24 H46 A14 11 0 0 1 18 24 Z" fill="#334155" stroke="#4a3525" strokeWidth="1.7" />
          <path d="M21 22 C21 12, 43 12, 43 22 Z" fill="#e11d48" stroke="#4a3525" strokeWidth="1.6" />
          <path d="M27 12 Q28 8 27 5 M35 12 Q36 8 35 5" stroke="#fb923c" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </svg>
      );

    case 'cafe_umbrella':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="18" ry="4" fill="#d9c6a5" opacity="0.6" />
          <line x1="32" y1="11" x2="32" y2="43" stroke="#4a3525" strokeWidth="2" />
          <ellipse cx="32" cy="30" rx="13" ry="4" fill="#e59e56" stroke="#4a3525" strokeWidth="1.6" />
          <path d="M12 18 Q32 4 52 18 Z" fill="#fb7185" stroke="#4a3525" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M24 18 Q32 6 40 18 Z" fill="#fffdf5" stroke="#4a3525" strokeWidth="1.2" />
        </svg>
      );

    case 'cherry_tree':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="16" ry="4" fill="#fbcfe8" opacity="0.7" />
          <rect x="29.5" y="26" width="5" height="18" rx="2" fill="#7c4d2b" stroke="#4a3525" strokeWidth="1.7" />
          <circle cx="22" cy="21" r="10" fill="#f9a8d4" stroke="#4a3525" strokeWidth="1.6" />
          <circle cx="40" cy="22" r="9.5" fill="#f472b6" stroke="#4a3525" strokeWidth="1.6" />
          <circle cx="32" cy="13" r="11" fill="#fbcfe8" stroke="#4a3525" strokeWidth="1.6" />
          <circle cx="28" cy="12" r="2" fill="#fff1f2" />
          <circle cx="38" cy="18" r="1.8" fill="#fff1f2" />
        </svg>
      );

    case 'boulder_garden':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="44" rx="22" ry="5" fill="#b7d99c" opacity="0.65" />
          <ellipse cx="24" cy="32" rx="13" ry="10" fill="#94a3b8" stroke="#4a3525" strokeWidth="1.7" />
          <ellipse cx="42" cy="35" rx="10" ry="7.5" fill="#cbd5e1" stroke="#4a3525" strokeWidth="1.7" />
          <circle cx="32" cy="38" r="5" fill="#4ade80" stroke="#4a3525" strokeWidth="1.5" />
          <circle cx="32" cy="37" r="1.8" fill="#fbbf24" />
        </svg>
      );

    case 'vending_kiosk':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="16" ry="4" fill="#cbd5e1" opacity="0.65" />
          <rect x="20" y="9" width="24" height="34" rx="2.5" fill="#0284c7" stroke="#4a3525" strokeWidth="1.8" />
          <rect x="23" y="13" width="13" height="19" rx="1.2" fill="#e0f2fe" stroke="#4a3525" strokeWidth="1.4" />
          <rect x="23" y="35" width="18" height="4.5" rx="1" fill="#1e293b" />
          <circle cx="40" cy="20" r="1.8" fill="#ffbd38" />
          <circle cx="40" cy="26" r="1.8" fill="#fb7185" />
        </svg>
      );

    case 'study_pod':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="21" ry="4.5" fill="#cbd5e1" opacity="0.6" />
          <rect x="14" y="16" width="36" height="26" rx="7" fill="#e0f2fe" stroke="#4a3525" strokeWidth="1.8" />
          <rect x="17" y="12" width="30" height="6" rx="3" fill="#2c8e99" stroke="#4a3525" strokeWidth="1.6" />
          <rect x="22" y="29" width="20" height="4" rx="1" fill="#d98a42" stroke="#4a3525" strokeWidth="1.3" />
          <circle cx="32" cy="24" r="3" fill="#ffbd38" />
        </svg>
      );

    case 'lamp_post':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="13" ry="3.5" fill="#cbd5e1" opacity="0.6" />
          <rect x="29.5" y="16" width="5" height="27" rx="1.5" fill="#334155" stroke="#4a3525" strokeWidth="1.5" />
          <circle cx="32" cy="13" r="7.5" fill="#fde68a" stroke="#4a3525" strokeWidth="1.7" />
          <circle cx="32" cy="13" r="3.5" fill="#fffbeb" />
        </svg>
      );

    case 'fountain':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="41" rx="23" ry="7" fill="#cbd5e1" stroke="#4a3525" strokeWidth="1.7" />
          <ellipse cx="32" cy="39" rx="18" ry="5" fill="#38bdf8" />
          <rect x="29" y="23" width="6" height="16" fill="#94a3b8" stroke="#4a3525" strokeWidth="1.5" />
          <ellipse cx="32" cy="23" rx="10" ry="3.5" fill="#e2e8f0" stroke="#4a3525" strokeWidth="1.5" />
          <path d="M32 20 Q25 10 20 22 M32 20 Q39 10 44 22" stroke="#bae6fd" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </svg>
      );

    case 'ping_pong':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="44" rx="22" ry="4.5" fill="#cbd5e1" opacity="0.6" />
          <polygon points="10,27 50,21 56,28 16,34" fill="#16a34a" stroke="#4a3525" strokeWidth="1.8" strokeLinejoin="round" />
          <line x1="30" y1="22" x2="36" y2="32" stroke="#fffdf5" strokeWidth="2" />
          <line x1="20" y1="33" x2="18" y2="43" stroke="#4a3525" strokeWidth="2.2" />
          <line x1="46" y1="30" x2="48" y2="41" stroke="#4a3525" strokeWidth="2.2" />
          <circle cx="42" cy="18" r="2.6" fill="#fffdf5" stroke="#4a3525" strokeWidth="1.2" />
        </svg>
      );

    case 'food_truck':
      return (
        <svg viewBox="0 0 64 52" className="w-12 h-10 shrink-0" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="24" ry="4.5" fill="#cbd5e1" opacity="0.65" />
          <rect x="10" y="16" width="34" height="22" rx="3" fill="#ffbd38" stroke="#4a3525" strokeWidth="1.8" />
          <path d="M44 22 H53 L56 30 V38 H44 Z" fill="#f59e0b" stroke="#4a3525" strokeWidth="1.8" strokeLinejoin="round" />
          <rect x="15" y="21" width="18" height="9" rx="1.2" fill="#e0f2fe" stroke="#4a3525" strokeWidth="1.4" />
          <rect x="13" y="19" width="22" height="3.5" rx="1" fill="#fb7185" stroke="#4a3525" strokeWidth="1.2" />
          <circle cx="20" cy="39" r="4.5" fill="#334155" stroke="#4a3525" strokeWidth="1.5" />
          <circle cx="47" cy="39" r="4.5" fill="#334155" stroke="#4a3525" strokeWidth="1.5" />
        </svg>
      );
  }
};
