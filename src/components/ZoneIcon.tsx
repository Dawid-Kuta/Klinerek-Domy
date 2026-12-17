import React from 'react';
import { Bath, BedDouble, Home, Sofa, Sparkles, Trash2, Utensils } from 'lucide-react';
import type { ZoneIconKey } from '../shared/seedData';

export const ZoneIcon: React.FC<{ iconKey: ZoneIconKey; size?: number }> = ({ iconKey, size = 22 }) => {
  switch (iconKey) {
    case 'utensils':
      return <Utensils size={size} aria-hidden="true" />;
    case 'bath':
      return <Bath size={size} aria-hidden="true" />;
    case 'sofa':
      return <Sofa size={size} aria-hidden="true" />;
    case 'bed':
      return <BedDouble size={size} aria-hidden="true" />;
    case 'trash':
      return <Trash2 size={size} aria-hidden="true" />;
    case 'home':
      return <Home size={size} aria-hidden="true" />;
    default:
      return <Sparkles size={size} aria-hidden="true" />;
  }
};
