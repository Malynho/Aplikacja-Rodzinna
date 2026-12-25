import type { ReactNode } from 'react'

// Free photos from Unsplash (Unsplash License); home and login (used in styles.css) are illustrations drawn for this app.
// Stored in the repo, so no request goes to a third party.
import home from '../assets/photos/home.webp'
import house from '../assets/photos/house.webp'
import mealPlan from '../assets/photos/meal-plan.webp'
import notes from '../assets/photos/notes.webp'
import pantry from '../assets/photos/pantry.webp'
import recipes from '../assets/photos/recipes.webp'
import shopping from '../assets/photos/shopping.webp'
import todo from '../assets/photos/todo.webp'

const PHOTOS = { home, house, mealPlan, notes, pantry, recipes, shopping, todo }
export type Photo = keyof typeof PHOTOS

// Page title on a photo that fades into the page background (decorative, so the alt text is empty).
export function PageHeader({ photo, title, children }: { photo: Photo; title: string; children?: ReactNode }) {
  return (
    <header className={`page-head${photo === 'home' ? ' tall' : ''}`}>
      <img className="page-photo" src={PHOTOS[photo]} alt="" />
      <h1>{title}</h1>
      {children}
    </header>
  )
}
