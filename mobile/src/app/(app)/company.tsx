import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { Card, Divider, ListRow } from '@/components/ui/Layout';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { useSession } from '@/stores/session';

export default function CompanySwitcher() {
  const router = useRouter();
  const companies = useSession((s) => s.context?.companies ?? []);
  const current = useSession((s) => s.company);
  const setCompany = useSession((s) => s.setCompany);

  return (
    <Screen edges={['bottom']}>
      <Card padded={false}>
        {companies.map((c, i) => (
          <View key={c.name}>
            {i > 0 ? <Divider inset={16} /> : null}
            <ListRow
              title={c.name}
              subtitle={`${c.abbr} · ${c.default_currency}`}
              chevron={false}
              accessibilityLabel={`${c.name}${c.name === current ? ', selected' : ''}`}
              right={c.name === current ? <Icon name="check" tone="primary" /> : null}
              onPress={() => {
                setCompany(c.name);
                router.back();
              }}
            />
          </View>
        ))}
      </Card>
    </Screen>
  );
}
