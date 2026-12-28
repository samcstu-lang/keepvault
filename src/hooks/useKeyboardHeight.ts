import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, KeyboardEvent, Platform } from 'react-native';

/**
 * Returns the exact vertical overlap (in px) where the keyboard covers the current window.
 * Automatically returns 0 when Android has already resized the window, avoiding double-gaps!
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onShow = (e: KeyboardEvent) => {
      const kbHeight = e.endCoordinates?.height ?? 0;
      const screenY = e.endCoordinates?.screenY ?? 0;
      const windowHeight = Dimensions.get('window').height;
      if (Platform.OS === 'android' && screenY > 0) {
        const overlap = Math.max(0, windowHeight - screenY);
        // If window already resized cleanly, overlap is near 0; otherwise use exact overlap
        setHeight(overlap > 24 ? Math.min(overlap, kbHeight) : 0);
      } else {
        setHeight(kbHeight);
      }
    };
    const onHide = () => {
      setHeight(0);
    };

    const showSub = Keyboard.addListener(showEvent, onShow);
    const hideSub = Keyboard.addListener(hideEvent, onHide);
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return height;
}
