import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import {
  createNavigatorFactory,
  getFocusedRouteNameFromRoute,
  TabActions,
  TabRouter,
  useNavigationBuilder,
} from '@react-navigation/native';
import type { DefaultNavigatorOptions, ParamListBase, TabNavigationState, TabRouterOptions } from '@react-navigation/native';
import type { BottomTabNavigationEventMap, BottomTabNavigationOptions } from '@react-navigation/bottom-tabs';
import { Tabs } from 'react-native-screens';

const items = {
  Home: { title: '홈', symbol: 'house', root: 'TutorialList' },
  Counter: { title: '코카운터', symbol: 'number', root: undefined },
  Community: { title: '커뮤니티', symbol: 'person.2', root: 'CommunityFeed' },
  MyPage: { title: '마이', symbol: 'person.crop.circle', root: 'MyProfile' },
} as const;

type NavigatorProps = DefaultNavigatorOptions<
  ParamListBase, string | undefined, TabNavigationState<ParamListBase>,
  BottomTabNavigationOptions, BottomTabNavigationEventMap, unknown
> & TabRouterOptions;

function IosTabNavigator(props: NavigatorProps) {
  const { state, descriptors, navigation, NavigationContent } = useNavigationBuilder(TabRouter, props);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const active = state.routes[state.index];
  const nested = getFocusedRouteNameFromRoute(active);
  const activeItem = Object.entries(items).find(([name]) => name === active.name)?.[1];

  return (
    <NavigationContent>
      <Tabs.Host
        tabBarTintColor="#FF7325"
        tabBarHidden={keyboardVisible || (nested !== undefined && nested !== activeItem?.root)}
        onNativeFocusChange={({ nativeEvent }) => {
          const route = state.routes.find(({ key }) => key === nativeEvent.tabKey);
          if (!route) return;
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (route.key !== active.key && !event.defaultPrevented) {
            navigation.dispatch({ ...TabActions.jumpTo(route.name), target: state.key });
          }
        }}
      >
        {state.routes.map((route) => {
          const item = Object.entries(items).find(([name]) => name === route.name)?.[1];
          if (!item) return null;
          return (
            <Tabs.Screen
              key={route.key}
              tabKey={route.key}
              isFocused={route.key === active.key}
              title={item.title}
              icon={{ ios: { type: 'sfSymbol', name: item.symbol } }}
            >
              {descriptors[route.key].render()}
            </Tabs.Screen>
          );
        })}
      </Tabs.Host>
    </NavigationContent>
  );
}

export const createIosTabNavigator = createNavigatorFactory(IosTabNavigator);
