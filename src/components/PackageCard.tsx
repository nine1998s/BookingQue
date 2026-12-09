"use client";

import React, { useRef } from "react";
import gsap from "gsap";
import { PackageCategory, PackageItem } from "@/lib/types";

export interface CardPalette {
  badge: string;
  boxSubtitle: string;
  pillBg: string;
  boxFrom: string;
  boxTo: string;
  spine: string;
  borderGlow: string;
}

const THAI_ASTRO_PALETTES: CardPalette[] = [
  {
    badge: "THE NATAL CHART",
    boxSubtitle: "พื้นดวงชะตา",
    pillBg: "#355C45",
    boxFrom: "#2C4D39",
    boxTo: "#15281C",
    spine: "#0F1E15",
    borderGlow: "rgba(111, 158, 123, 0.55)",
  },
  {
    badge: "THE TRANSIT",
    boxSubtitle: "ดวงจรรายปี",
    pillBg: "#6D5B40",
    boxFrom: "#5D4D36",
    boxTo: "#342A1C",
    spine: "#261E14",
    borderGlow: "rgba(217, 194, 140, 0.5)",
  },
  {
    badge: "THE INSIGHT",
    boxSubtitle: "เจาะลึกรายเรื่อง",
    pillBg: "#2B5359",
    boxFrom: "#224348",
    boxTo: "#11262A",
    spine: "#0B1A1D",
    borderGlow: "rgba(104, 178, 186, 0.5)",
  },
  {
    badge: "AUSPICIOUS TIME",
    boxSubtitle: "วางฤกษ์มงคล",
    pillBg: "#5E363D",
    boxFrom: "#522C33",
    boxTo: "#2E161B",
    spine: "#210F13",
    borderGlow: "rgba(196, 128, 138, 0.5)",
  },
];

const TAROT_PALETTES: CardPalette[] = [
  {
    badge: "THE ANSWER",
    boxSubtitle: "THE ANSWER",
    pillBg: "#6D5B40",
    boxFrom: "#5D4D36",
    boxTo: "#342A1C",
    spine: "#261E14",
    borderGlow: "rgba(217, 194, 140, 0.5)",
  },
  {
    badge: "THE CLARITY",
    boxSubtitle: "THE CLARITY",
    pillBg: "#564770",
    boxFrom: "#493C61",
    boxTo: "#29203A",
    spine: "#1D162B",
    borderGlow: "rgba(167, 147, 209, 0.5)",
  },
  {
    badge: "BEYOND THE CARDS",
    boxSubtitle: "BEYOND THE CARDS",
    pillBg: "#5E363D",
    boxFrom: "#522C33",
    boxTo: "#2E161B",
    spine: "#210F13",
    borderGlow: "rgba(196, 128, 138, 0.5)",
  },
  {
    badge: "MYSTIC TAROT",
    boxSubtitle: "MYSTIC TAROT",
    pillBg: "#355C45",
    boxFrom: "#2C4D39",
    boxTo: "#15281C",
    spine: "#0F1E15",
    borderGlow: "rgba(111, 158, 123, 0.55)",
  },
];

export function getPackagePalette(category: PackageCategory, index: number): CardPalette {
  const palettes = category === "tarot" ? TAROT_PALETTES : THAI_ASTRO_PALETTES;
  return palettes[index % palettes.length];
}

interface PackageCardProps {
  pkg: PackageItem;
  index: number;
  category: PackageCategory;
  imageSrc: string;
  onSelect: (pkg: PackageItem) => void;
  onViewDetails: (pkg: PackageItem) => void;
}

export default function PackageCard({
  pkg,
  index,
  category,
  imageSrc,
  onSelect,
  onViewDetails,
}: PackageCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const palette = getPackagePalette(category, index);
  const isPng = imageSrc.endsWith(".png");

  const handlePointerEnter = () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (cardRef.current) {
      gsap.to(cardRef.current, {
        y: -3,
        borderColor: palette.borderGlow,
        duration: 0.28,
        ease: "power2.out",
      });
    }
    if (boxRef.current) {
      gsap.to(boxRef.current, {
        rotateY: -10,
        scale: 1.04,
        duration: 0.32,
        ease: "power2.out",
      });
    }
  };

  const handlePointerLeave = () => {
    if (cardRef.current) {
      gsap.to(cardRef.current, {
        y: 0,
        borderColor: "rgba(38, 56, 45, 0.9)",
        duration: 0.3,
        ease: "power2.out",
      });
    }
    if (boxRef.current) {
      gsap.to(boxRef.current, {
        rotateY: 0,
        scale: 1,
        duration: 0.35,
        ease: "power2.out",
      });
    }
  };

  return (
    <div
      ref={cardRef}
      role="button"
      tabIndex={0}
      data-package-card
      onClick={() => onSelect(pkg)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(pkg);
        }
      }}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      className="group relative w-full text-left rounded-2xl bg-[#0D1511] border border-[#26382D] p-3.5 shadow-lg shadow-black/40 overflow-hidden active:scale-[0.985] transition-transform cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#6F9E7B]/60"
    >
      {/* Subtle radial glow inside card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-10 -top-10 w-36 h-36 rounded-full opacity-20 blur-2xl"
        style={{ backgroundColor: palette.pillBg }}
      />

      <div className="relative flex items-stretch gap-3.5">
        {/* LEFT: 3D Collector Box */}
        <div
          className="shrink-0 w-[96px] sm:w-[104px] flex items-center justify-center pl-2"
          style={{ perspective: "700px" }}
        >
          <div
            ref={boxRef}
            data-package-box
            className="relative w-full h-[140px] rounded-r-md rounded-l-[2px] shadow-[6px_10px_20px_rgba(0,0,0,0.65)]"
            style={{
              background: `linear-gradient(155deg, ${palette.boxFrom} 0%, ${palette.boxTo} 100%)`,
              transformStyle: "preserve-3d",
            }}
          >
            {/* 3D Left Book Spine */}
            <div
              aria-hidden="true"
              className="absolute top-[2px] bottom-[2px] -left-[10px] w-[10px] rounded-l-[3px] border-l border-y border-[#D9C28C]/35"
              style={{
                backgroundColor: palette.spine,
                transform: "skewY(22deg)",
                transformOrigin: "right center",
              }}
            />

            {/* Gold inner frame */}
            <div className="absolute inset-[5px] rounded-[3px] border border-[#E6D19C]/45 flex flex-col items-center justify-between py-2 px-1.5 text-center overflow-hidden">
              <div>
                <div className="text-[6.5px] tracking-[0.18em] text-[#E6D19C]/85 font-semibold uppercase">
                  ARMKANGHORA
                </div>
                <div className="text-[7px] font-bold text-[#F5EFE0] tracking-wider leading-tight mt-0.5 line-clamp-1">
                  {palette.boxSubtitle}
                </div>
              </div>

              {/* Center Artwork from real category images */}
              <div className="w-[62px] h-[64px] rounded-sm overflow-hidden flex items-center justify-center bg-black/25 border border-[#E6D19C]/30 p-0.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageSrc}
                  alt={pkg.name}
                  className={`w-full h-full ${
                    isPng ? "object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]" : "object-cover"
                  }`}
                />
              </div>

              <div className="text-[6.5px] tracking-[0.14em] text-[#E6D19C]/85 font-semibold uppercase">
                {pkg.duration_minutes} MIN
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: Header Pill + Title + Description + Price/Duration */}
        <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
          <div className="space-y-1.5">
            {/* Colored Top Pill Banner (like THE ANSWER / THE CLARITY / BEYOND THE CARDS) */}
            <div
              className="w-full rounded-lg py-1 px-2.5 text-center text-[11px] font-bold tracking-[0.14em] uppercase text-[#F5EFE0] shadow-xs"
              style={{ backgroundColor: palette.pillBg }}
            >
              {palette.badge}
            </div>

            {/* Package Title */}
            <h3 className="text-[15px] font-bold text-[#F3E9D2] leading-snug pt-0.5">
              {pkg.name}
            </h3>

            {/* Category Sub-label */}
            <div className="text-[11px] font-medium text-[#8FA899]">
              {category === "tarot"
                ? `ไพ่ทาโรต์ • ชุดที่ ${index + 1}`
                : `โหราศาสตร์ไทย • แพ็กเกจที่ ${index + 1}`}
            </div>

            {/* Description (clickable to open full details popup) */}
            {pkg.description && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onViewDetails(pkg);
                }}
                className="group/desc w-full text-left rounded-lg -mx-1.5 px-1.5 py-1 hover:bg-white/5 transition-colors focus:outline-none focus:ring-1 focus:ring-[#6F9E7B]/60"
              >
                <p className="text-xs text-[#CFDAD2] leading-relaxed line-clamp-3">
                  {pkg.description}
                </p>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D9C28C] group-hover/desc:underline mt-1">
                  ดูรายละเอียดทั้งหมด
                </span>
              </button>
            )}
          </div>

          {/* Bottom Price & Duration Row */}
          <div className="mt-3 pt-2 border-t border-[#1D2D23] flex items-baseline justify-between gap-2">
            <span className="text-lg font-bold text-[#E6D19C] tracking-tight">
              ฿{Number(pkg.price).toLocaleString("th-TH")}
            </span>
            <span className="text-xs font-medium text-[#9BB0A3]">
              {pkg.duration_minutes} นาที
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
