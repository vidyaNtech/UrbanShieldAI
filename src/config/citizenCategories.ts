/**
 * UrbanShield AI - Citizen Civic Issue Categories
 * Scoped exclusively to everyday civic and public infrastructure problems
 * for the Citizen experience without altering Authority/Admin shared categories.
 */

import type { IncidentCategory, UrbanIncident } from '../types/incident';

export type CitizenCivicCategoryId =
  | 'potholes_roads'
  | 'drainage'
  | 'waste'
  | 'streetlights'
  | 'public_transport'
  | 'footpaths'
  | 'other_infrastructure';

export interface CitizenCivicCategory {
  id: CitizenCivicCategoryId;
  label: string;
  filterLabel: string;
  shortLabel: string;
  iconName: string;
  color: string;
  bgColor: string;
  borderColor: string;
  description: string;
}

export const CITIZEN_CIVIC_CATEGORIES: CitizenCivicCategory[] = [
  {
    id: 'potholes_roads',
    label: 'Potholes and damaged roads',
    filterLabel: 'Potholes & Damaged Roads',
    shortLabel: 'Potholes & Roads',
    iconName: 'AlertCircle',
    color: '#1D4ED8',
    bgColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    description: 'Road craters, broken asphalt, uneven patches, and carriageway damage.'
  },
  {
    id: 'drainage',
    label: 'Drainage and blocked drains',
    filterLabel: 'Drainage & Blocked Drains',
    shortLabel: 'Drainage & Drains',
    iconName: 'Waves',
    color: '#0284C7',
    bgColor: '#F0F9FF',
    borderColor: '#BAE6FD',
    description: 'Choked stormwater drains, overflowing culverts, and street waterlogging.'
  },
  {
    id: 'waste',
    label: 'Waste and garbage accumulation',
    filterLabel: 'Waste Accumulation',
    shortLabel: 'Waste & Garbage',
    iconName: 'Trash2',
    color: '#0F766E',
    bgColor: '#F0FDFA',
    borderColor: '#99F6E4',
    description: 'Uncollected garbage piles, overflowing bins, and illegal dumping spots.'
  },
  {
    id: 'streetlights',
    label: 'Damaged or non-functional streetlights',
    filterLabel: 'Damaged Streetlights',
    shortLabel: 'Streetlights',
    iconName: 'Lightbulb',
    color: '#B45309',
    bgColor: '#FFFBEB',
    borderColor: '#FDE68A',
    description: 'Dark street stretches, flickering lamps, and damaged lighting poles.'
  },
  {
    id: 'public_transport',
    label: 'Bus stand and public transport infrastructure issues',
    filterLabel: 'Bus Stand Issues',
    shortLabel: 'Bus Stands & Transit',
    iconName: 'Bus',
    color: '#4338CA',
    bgColor: '#EEF2FF',
    borderColor: '#C7D2FE',
    description: 'Damaged bus shelters, missing route boards, and unsafe transit stops.'
  },
  {
    id: 'footpaths',
    label: 'Footpath and pedestrian infrastructure damage',
    filterLabel: 'Footpath & Pedestrian Infrastructure',
    shortLabel: 'Footpaths & Walkways',
    iconName: 'Footprints',
    color: '#0369A1',
    bgColor: '#F0F9FF',
    borderColor: '#BAE6FD',
    description: 'Broken sidewalk slabs, uncovered drains on walkways, and blocked crossings.'
  },
  {
    id: 'other_infrastructure',
    label: 'Other civic and public infrastructure issues',
    filterLabel: 'Other Civic Issues',
    shortLabel: 'Other Civic Issues',
    iconName: 'Building2',
    color: '#475569',
    bgColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    description: 'Public utility damage, missing road signage, and general civic hazards.'
  }
];

/**
 * Categories belonging to environmental/climate monitoring rather than everyday
 * citizen civic infrastructure reporting. Excluded from the Citizen dashboard feed.
 */
const EXCLUDED_NON_CIVIC_CATEGORIES: ReadonlySet<IncidentCategory> = new Set([
  'extreme_heat',
  'water_stress',
  'environmental_risks'
]);

/**
 * Returns true when an incident represents an everyday civic/infrastructure issue
 * suitable for the Citizen dashboard.
 */
export function isCitizenCivicIncident(incident: UrbanIncident): boolean {
  return !EXCLUDED_NON_CIVIC_CATEGORIES.has(incident.category);
}

/**
 * Maps any civic UrbanIncident into one of the 7 Citizen Civic Issue Categories.
 */
export function mapIncidentToCitizenCategory(incident: UrbanIncident): CitizenCivicCategory {
  const text = `${incident.title} ${incident.description} ${incident.landmark || ''}`.toLowerCase();

  if (text.includes('streetlight') || text.includes('street light') || text.includes('lamp post')) {
    return CITIZEN_CIVIC_CATEGORIES[3];
  }
  if (text.includes('bus stand') || text.includes('bus stop') || text.includes('shelter') || text.includes('transit')) {
    return CITIZEN_CIVIC_CATEGORIES[4];
  }
  if (text.includes('footpath') || text.includes('pedestrian') || text.includes('sidewalk') || text.includes('walkway')) {
    return CITIZEN_CIVIC_CATEGORIES[5];
  }

  switch (incident.category) {
    case 'potholes':
    case 'road_damage':
      return CITIZEN_CIVIC_CATEGORIES[0];
    case 'blocked_drainage':
    case 'flooding_waterlogging':
      return CITIZEN_CIVIC_CATEGORIES[1];
    case 'waste_accumulation':
      return CITIZEN_CIVIC_CATEGORIES[2];
    case 'damaged_streetlights':
      return CITIZEN_CIVIC_CATEGORIES[3];
    case 'bus_stand_issues':
      return CITIZEN_CIVIC_CATEGORIES[4];
    case 'footpath_damage':
      return CITIZEN_CIVIC_CATEGORIES[5];
    case 'infrastructure_damage':
    case 'other_civic':
    default:
      return CITIZEN_CIVIC_CATEGORIES[6];
  }
}

export function getCitizenCategoryById(id: CitizenCivicCategoryId): CitizenCivicCategory {
  return CITIZEN_CIVIC_CATEGORIES.find(c => c.id === id) || CITIZEN_CIVIC_CATEGORIES[6];
}
