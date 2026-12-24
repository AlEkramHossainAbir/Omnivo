import { PaintBoardIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { assignedDesignOf, type ConsoleWorkspace } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, Card, CardHeader, Dialog } from '@omnivo/ui';
import { useState } from 'react';

import { localTimeZone, useCan } from '../lib/staff';
import { TemplateDialog } from './template-dialog';

// Step 42 (29e before it): the "Shop template" card on a workspace's page. Everyone who may open
// the page sees the shop's one template; only a super admin (platform.designs.manage) changes it.

export function ShopDesignsCard({ workspace }: { workspace: ConsoleWorkspace }) {
  const { t, format } = useLocale();
  const canManage = useCan('platform.designs.manage');
  const [changing, setChanging] = useState(false);
  const { shop, granted } = workspace.designs;
  // What the shop draws, else what it will start with
  const design = shop ?? assignedDesignOf(granted.map((row) => row.design));
  // Classic has no row (every workspace starts on it), so nobody gave it
  const given = granted.find((row) => row.design === design);
  const date = given && format.dateTime(new Date(given.grantedAt), localTimeZone());

  return (
    <Card>
      <CardHeader title={t('admin.templates.cardTitle')} subtitle={t('admin.templates.cardHint')} />
      <div className="grid gap-3 px-5 pt-3 pb-5">
        <div className="flex flex-wrap items-center gap-3 rounded-control border border-line px-3 py-3">
          <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
            <HugeiconsIcon icon={PaintBoardIcon} size={16} strokeWidth={1.5} />
          </span>
          <span className="grid min-w-0 flex-1">
            <span className="text-body-sm font-medium text-ink">
              {t(`admin.templates.names.${design}`)}
            </span>
            <span className="text-caption text-ink-3 tabular-nums">
              {given === undefined
                ? t(`admin.templates.lines.${design}`)
                : given.grantedBy === null
                  ? t('admin.templates.givenBySystem', { date })
                  : t('admin.templates.given', { name: given.grantedBy.fullName, date })}
            </span>
          </span>
          {canManage && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setChanging(true);
              }}
            >
              {t('admin.templates.change')}
            </Button>
          )}
        </div>
        {shop === null && (
          <p className="text-label text-ink-3">{t('admin.templates.waitsForShop')}</p>
        )}
      </div>

      <Dialog open={changing} onOpenChange={setChanging}>
        {changing && (
          <TemplateDialog
            workspace={workspace}
            current={design}
            onDone={() => {
              setChanging(false);
            }}
          />
        )}
      </Dialog>
    </Card>
  );
}
