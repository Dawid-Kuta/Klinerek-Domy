import React from 'react';
import type { AvatarKey } from '../shared/seedData';

interface AvatarProps {
  avatarKey: AvatarKey;
  size?: number;
}

interface MascotPalette {
  bg: string;
  ring: string;
  fur: string;
  furDark: string;
  innerEar: string;
  muzzle: string;
}

const PALETTES: Record<AvatarKey, MascotPalette> = {
  cat: {
    bg: '#fde0d3',
    ring: '#c2593f',
    fur: '#f59e6c',
    furDark: '#7c341e',
    innerEar: '#fbcfe8',
    muzzle: '#fff7ed',
  },
  fox: {
    bg: '#fef3c7',
    ring: '#d97706',
    fur: '#ea580c',
    furDark: '#7c2d12',
    innerEar: '#fde68a',
    muzzle: '#ffffff',
  },
  dog: {
    bg: '#d4eff8',
    ring: '#25708a',
    fur: '#7dd3fc',
    furDark: '#164e63',
    innerEar: '#bae6fd',
    muzzle: '#f0f9ff',
  },
  bunny: {
    bg: '#e7defc',
    ring: '#7c4da8',
    fur: '#ddd6fe',
    furDark: '#4c1d95',
    innerEar: '#f9a8d4',
    muzzle: '#ffffff',
  },
  bear: {
    bg: '#dcfce7',
    ring: '#3e6f63',
    fur: '#a7f3d0',
    furDark: '#14532d',
    innerEar: '#6ee7b7',
    muzzle: '#ecfdf5',
  },
  owl: {
    bg: '#fce7f3',
    ring: '#9d2c68',
    fur: '#f472b6',
    furDark: '#701a45',
    innerEar: '#fbcfe8',
    muzzle: '#fdf2f8',
  },
};

/**
 * Uniwersalne, pastelowe awatary zwierzaków dla wszystkich domowników (bez przypisanych imion ani płci).
 */
export const MemberAvatar: React.FC<AvatarProps> = ({ avatarKey, size = 36 }) => {
  const p = PALETTES[avatarKey] ?? PALETTES.cat;

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="29.5" fill={p.bg} stroke={p.ring} strokeWidth="2.5" />

      {/* Uszy w zależności od wybranego zwierzaka */}
      {(avatarKey === 'cat' || avatarKey === 'fox') && (
        <>
          <polygon
            points="14,29 18,12 28,23"
            fill={p.fur}
            stroke={p.furDark}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <polygon
            points="50,29 46,12 36,23"
            fill={p.fur}
            stroke={p.furDark}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <polygon points="17,26 19.5,16 25,23" fill={p.innerEar} />
          <polygon points="47,26 44.5,16 39,23" fill={p.innerEar} />
        </>
      )}

      {avatarKey === 'bunny' && (
        <>
          <ellipse
            cx="23"
            cy="17"
            rx="4.8"
            ry="10.5"
            fill={p.fur}
            stroke={p.furDark}
            strokeWidth="2"
          />
          <ellipse
            cx="41"
            cy="17"
            rx="4.8"
            ry="10.5"
            fill={p.fur}
            stroke={p.furDark}
            strokeWidth="2"
          />
          <ellipse cx="23" cy="17.5" rx="2.3" ry="6.5" fill={p.innerEar} />
          <ellipse cx="41" cy="17.5" rx="2.3" ry="6.5" fill={p.innerEar} />
        </>
      )}

      {avatarKey === 'bear' && (
        <>
          <circle cx="17" cy="19" r="6.5" fill={p.fur} stroke={p.furDark} strokeWidth="2" />
          <circle cx="47" cy="19" r="6.5" fill={p.fur} stroke={p.furDark} strokeWidth="2" />
          <circle cx="17" cy="19" r="3.2" fill={p.innerEar} />
          <circle cx="47" cy="19" r="3.2" fill={p.innerEar} />
        </>
      )}

      {avatarKey === 'dog' && (
        <>
          <ellipse
            cx="14.5"
            cy="33"
            rx="4.5"
            ry="9.5"
            fill={p.fur}
            stroke={p.furDark}
            strokeWidth="2"
          />
          <ellipse
            cx="49.5"
            cy="33"
            rx="4.5"
            ry="9.5"
            fill={p.fur}
            stroke={p.furDark}
            strokeWidth="2"
          />
        </>
      )}

      {/* Głowa */}
      <ellipse
        cx="32"
        cy="36"
        rx="17"
        ry="15"
        fill={p.fur}
        stroke={p.furDark}
        strokeWidth="2.1"
      />

      {/* Pyszczek / detale sówki */}
      {avatarKey === 'owl' ? (
        <>
          <circle cx="25.5" cy="34" r="5.5" fill={p.muzzle} stroke={p.furDark} strokeWidth="1.6" />
          <circle cx="38.5" cy="34" r="5.5" fill={p.muzzle} stroke={p.furDark} strokeWidth="1.6" />
          <circle cx="25.5" cy="34" r="2.3" fill={p.furDark} />
          <circle cx="38.5" cy="34" r="2.3" fill={p.furDark} />
          <polygon points="32,37 29,42 35,42" fill="#f59e0b" stroke={p.furDark} strokeWidth="1.4" />
        </>
      ) : (
        <>
          <ellipse cx="32" cy="40.5" rx="8.5" ry="6.2" fill={p.muzzle} />
          <circle cx="25.5" cy="33.5" r="2.3" fill={p.furDark} />
          <circle cx="38.5" cy="33.5" r="2.3" fill={p.furDark} />
          <circle cx="21" cy="37.5" r="2.1" fill="#f472b6" opacity="0.55" />
          <circle cx="43" cy="37.5" r="2.1" fill="#f472b6" opacity="0.55" />
          <ellipse cx="32" cy="38.2" rx="2.4" ry="1.8" fill={p.furDark} />
          <path
            d="M28.5 42.2 C30.5 44.3 33.5 44.3 35.5 42.2"
            fill="none"
            stroke={p.furDark}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
};

/**
 * Maskotka domku Klinerek.
 */
export const HomeBrandMascot: React.FC<{ size?: number }> = ({ size = 56 }) => (
  <svg width={size} height={size} viewBox="0 0 72 72" aria-hidden="true">
    <circle cx="36" cy="36" r="33" fill="#fff3e0" stroke="#9a4b2a" strokeWidth="2.5" />
    {/* Daszek domku */}
    <path
      d="M14 35 L36 16 L58 35"
      fill="none"
      stroke="#b84a39"
      strokeWidth="4.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Ściany domku */}
    <rect
      x="20"
      y="33"
      width="32"
      height="23"
      rx="5"
      fill="#fffaf3"
      stroke="#9a4b2a"
      strokeWidth="2.4"
    />
    {/* Uśmiechnięta buzia domku */}
    <circle cx="30" cy="42" r="2.3" fill="#2d2424" />
    <circle cx="42" cy="42" r="2.3" fill="#2d2424" />
    <circle cx="26.5" cy="45.5" r="2" fill="#f48fb1" opacity="0.65" />
    <circle cx="45.5" cy="45.5" r="2" fill="#f48fb1" opacity="0.65" />
    <path
      d="M32 47.5 C34.5 50 37.5 50 40 47.5"
      fill="none"
      stroke="#b84a39"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
  </svg>
);
