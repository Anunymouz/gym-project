import { Alert } from 'react-native';
import { router } from 'expo-router';

/** To the Gyms tab, closing whatever is open on top of the tabs. */
export const findGym = () => router.dismissTo('/gyms');

/** Everyone can look around the feed; liking, commenting, following and posting need a gym. */
export function askToJoinGym(onStay?: () => void): void {
  Alert.alert('Join a gym to take part', 'You can see every post on the feed. To like, comment, post and follow people, join a gym on BGYM.', [
    { text: 'Not now', style: 'cancel', onPress: onStay },
    { text: 'Find a gym', onPress: findGym },
  ]);
}
