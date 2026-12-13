import { Eye, Target, TrendingUp, Wallet } from 'lucide-react';
import { usePathname } from 'next/navigation';

const WALLETS = '/who-knew/buyers';

const LINKS = [
  {
    href: '/who-knew',
    label: 'Who knew',
    icon: Eye,
    owns: (path: string) => path.startsWith('/who-knew') && !path.startsWith(WALLETS),
  },
  {
    href: '/',
    label: 'Moves',
    icon: TrendingUp,
    owns: (path: string) => path === '/' || path.startsWith('/notes'),
  },
  {
    href: WALLETS,
    label: 'Wallets',
    icon: Wallet,
    owns: (path: string) => path.startsWith(WALLETS),
  },
  {
    href: '/grades',
    label: 'Track record',
    icon: Target,
    owns: (path: string) => path.startsWith('/grades'),
  },
] as const;

/** The four screens of the web view, each marked current when the open page belongs to it. */
export function useNavLinks() {
  const path = usePathname();
  return LINKS.map(({ owns, ...link }) => ({ ...link, current: owns(path) }));
}
