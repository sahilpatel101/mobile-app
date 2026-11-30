import { useTranslation } from 'react-i18next';

import { ComingSoonScreen } from '@/components/ui/ComingSoon';

export default function CopilotTab() {
  const { t } = useTranslation();
  return (
    <ComingSoonScreen title={t('copilot.title')} hint={t('copilot.hint')} icon="auto-awesome" />
  );
}
