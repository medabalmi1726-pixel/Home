import dalTadkaImg from '../assets/images/recipe_dal_tadka_1796994781611.jpg';
import masalaDosaImg from '../assets/images/recipe_masala_dosa_1796994784083.jpg';
import paneerTikkaImg from '../assets/images/recipe_paneer_tikka_1796994781187.jpg';
import mangoLassiImg from '../assets/images/recipe_mango_lassi_parfait_1796994783015.jpg';

export interface StarterDishAsset {
  id: string;
  label: string;
  filename: string;
  url: string;
}

export const STARTER_RECIPE_IMAGES = {
  dalTadka: dalTadkaImg,
  masalaDosa: masalaDosaImg,
  paneerTikka: paneerTikkaImg,
  mangoLassi: mangoLassiImg,
} as const;

export const STARTER_DISH_GALLERY: StarterDishAsset[] = [
  {
    id: 'dal',
    label: 'Yellow Dal Tadka',
    filename: 'recipe_dal_tadka_1796994781611.jpg',
    url: dalTadkaImg,
  },
  {
    id: 'dosa',
    label: 'Crispy Masala Dosa',
    filename: 'recipe_masala_dosa_1796994784083.jpg',
    url: masalaDosaImg,
  },
  {
    id: 'paneer',
    label: 'Paneer Tikka Skewers',
    filename: 'recipe_paneer_tikka_1796994781187.jpg',
    url: paneerTikkaImg,
  },
  {
    id: 'lassi',
    label: 'Mango Lassi Parfait',
    filename: 'recipe_mango_lassi_parfait_1796994783015.jpg',
    url: mangoLassiImg,
  },
];

/**
 * Resolves any saved starter asset reference cleanly across Vite dev (`/src/assets/...`)
 * and production (`dist/assets/...`) hashes, while passing through `/api/recipe-images/*` URLs.
 */
export function resolveRecipeImageUrl(rawUrl: string | null | undefined): string {
  const url = (rawUrl ?? '').trim();
  if (!url) return '';
  for (const item of STARTER_DISH_GALLERY) {
    if (url.includes(item.filename) || url === item.url) {
      return item.url;
    }
  }
  return url;
}
