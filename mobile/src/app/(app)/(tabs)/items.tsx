import { DocList } from '@/components/data/DocList';
import { Screen } from '@/components/ui/Screen';
import { itemsModule } from '@/modules/registry';

export default function ItemsTab() {
  return (
    <Screen scroll={false}>
      <DocList module={itemsModule} />
    </Screen>
  );
}
