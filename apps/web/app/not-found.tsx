import { connection } from 'next/server';
import { NotFoundPage } from '@/components/layout/not-found-page.tsx';

/**
 * Drawn for each request: a page built once with the image would read the settings of the build,
 * not of the server, and say "Demo data" on the live site.
 */
export default async function NotFound() {
  await connection();
  return <NotFoundPage message="This page does not exist." />;
}
