import { useLocale } from '@omnivo/i18n';
import { Card, cn, Logo } from '@omnivo/ui';
import type { ReactNode } from 'react';

// Decision 7: the sign-in is one centered card, without the ERP's side panel (that panel sells the
// product to a customer; the team needs none of it). The frame is the invitation page's: the logo
// at the top, the card in the middle of what is left. 420px holds the password form; the setup's
// QR code and the recovery codes need 480px
export function SignInFrame({ wide = false, children }: { wide?: boolean; children: ReactNode }) {
  const { t } = useLocale();
  return (
    <div className="flex min-h-dvh flex-col bg-bg px-4 py-8 sm:px-16">
      <div className="flex items-center gap-2.5">
        <Logo />
        {/* Which console this is, next to the same logo as the ERP: a staff member who has both
            open must never type a staff password into the wrong one */}
        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-caption font-medium text-brand">
          {t('admin.badge')}
        </span>
      </div>
      <main className="flex flex-1 items-center justify-center py-10">
        {/* The wizard panel's padding: 32px, 22px on a phone */}
        <Card className={cn('w-full p-[22px] sm:p-8', wide ? 'max-w-[480px]' : 'max-w-[420px]')}>
          {children}
        </Card>
      </main>
    </div>
  );
}
