import type { MatchCategory } from '@/types/bigball';

export const MATCH_CATEGORIES: Array<{
  key: MatchCategory;
  label: string;
  description: string;
  badgeVariant: 'electric' | 'gold' | 'success' | 'live' | 'neutral';
}> = [
  {
    key: 'international',
    label: 'International',
    description: 'Men’s bilateral tours, ODIs, T20Is, and ICC contests',
    badgeVariant: 'electric',
  },
  {
    key: 'women',
    label: 'Women',
    description: 'Women’s international series and franchise cricket',
    badgeVariant: 'live',
  },
  {
    key: 'leagues',
    label: 'T20 & Franchise Leagues',
    description: 'IPL, BBL, PSL, Super Smash, and global franchise leagues',
    badgeVariant: 'gold',
  },
  {
    key: 'domestic',
    label: 'Domestic',
    description: 'Vijay Hazare Trophy, state one-day, and first-class matches',
    badgeVariant: 'success',
  },
  {
    key: 'other',
    label: 'Regional & Club',
    description: 'Regional tournaments, emerging sides, and club fixtures',
    badgeVariant: 'neutral',
  },
];

export function getCategoryMeta(key?: MatchCategory) {
  return (
    MATCH_CATEGORIES.find((c) => c.key === key) ??
    MATCH_CATEGORIES[MATCH_CATEGORIES.length - 1]
  );
}
