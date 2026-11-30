import { getCollection, type CollectionEntry } from 'astro:content';
import { serviceBySlug } from '@/config/services';

export type Project = CollectionEntry<'projekte'>;

/** Alle sichtbaren Projekte, sortiert nach `order`, dann nach Jahr (neu zuerst). */
export async function getProjects(): Promise<Project[]> {
  const all = await getCollection('projekte', ({ data }) => !data.hidden);
  return all.sort(
    (a, b) => a.data.order - b.data.order || (b.data.year ?? '').localeCompare(a.data.year ?? ''),
  );
}

export async function getFeaturedProjects(): Promise<Project[]> {
  const projects = await getProjects();
  const featured = projects.filter((p) => p.data.featured);
  return featured.length ? featured : projects.slice(0, 4);
}

/** Leistungsnamen eines Projekts in lesbarer Form. */
export function serviceLabels(project: Project): string[] {
  return project.data.services.map((slug) => serviceBySlug(slug)?.title ?? slug);
}

export function projectUrl(project: Project): string {
  return `/arbeiten/${project.id}`;
}

/** Zweistellige Nummer, z. B. 1 → „01“. */
export const pad = (n: number) => String(n).padStart(2, '0');
