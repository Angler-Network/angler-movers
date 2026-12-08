import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <p className="text-app-muted">This note does not exist.</p>
      <Link href="/" className="mt-3 inline-block underline">
        All moves
      </Link>
    </div>
  );
}
