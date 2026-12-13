/** A check-in's colors. 'stone' is Home's own grey, not offered for others. */
export type Accent = 'peach' | 'mint' | 'sky' | 'lavender' | 'cream' | 'rose' | 'stone';
// Every icon a check-in can use. The first ten are the originals, so saved check-ins keep working.
// Components live in src/design/icons.tsx; this list stays plain so tests can run without them.
export const iconNames = [
  'home',
  'gym',
  'grocery',
  'coffee',
  'work',
  'pin',
  'heart',
  'plane',
  'book',
  'leaf',
  'school',
  'campus',
  'office',
  'hospital',
  'church',
  'hotel',
  'store',
  'library',
  'friends',
  'bed',
  'restaurant',
  'pizza',
  'bakery',
  'sandwich',
  'dessert',
  'cake',
  'bar',
  'wine',
  'shopping',
  'cart',
  'gift',
  'salon',
  'gas',
  'pharmacy',
  'laundry',
  'bike',
  'walk',
  'hike',
  'park',
  'beach',
  'sports',
  'trophy',
  'camping',
  'car',
  'train',
  'bus',
  'boat',
  'luggage',
  'explore',
  'landmark',
  'baby',
  'pet',
  'dog',
  'cat',
  'doctor',
  'family',
  'smile',
  'music',
  'movie',
  'games',
  'art',
  'camera',
  'tickets',
  'sun',
  'moon',
  'star',
  'flower',
  'garden',
  'rain',
  // Home's and Other's own icons (see HOME_ICONS and OTHER_ICONS in domain.ts).
  'homeHeart',
  'homeWifi',
  'apartment',
  'castle',
  'pinCheck',
  'navigation',
  'flag',
] as const;
export type IconName = (typeof iconNames)[number];
export type Preset = {
  id: string;
  name: string;
  icon: IconName;
  color: Accent;
  message: string;
  recipientId: string;
  favorite: boolean;
  order: number;
};
export type Place = {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  radius: number;
  presetId: string;
  recipientId: string;
  enabled: boolean;
  departureReminder: boolean;
};
export type Preferences = {
  defaultRecipient: string;
  defaultPreset: string;
  defaultMessage: string;
  /** Smart Check-In's "Show after": minutes between a trigger and the Live Activity. */
  reminderMinutes: 1 | 5 | 10;
  /** Smart Check-In on or off. Manual check-ins always work either way. */
  smartCheckIn: boolean;
  /** Days Smart Check-In may start: 0 = Sunday … 6 = Saturday. */
  activeDays: number[];
  /** Trigger: leaving a remembered place, or the spot you last checked in from. */
  departureReminders: boolean;
  /**
   * The words "Coming" prepares, offered after you leave where you last checked in. It's a
   * heading-home status, not an arrival, so it's kept apart from the Home check-in.
   */
  comingMessage: string;
  /**
   * What "Leaving" sends, as written. Empty: Arrive writes it, naming where you last checked
   * in, e.g. "Leaving work now".
   */
  leavingMessage: string;
  /** Trigger: going separate ways from the paired person. Location leaves the phone only then. */
  smartReminders: boolean;
  /** Show the active reminder on the Lock Screen (a Live Activity) instead of only a notification. */
  lockScreenReminder: boolean;
  /** How the Lock Screen reminder looks: a light card, or dark glass. */
  lockScreenStyle: 'soft' | 'glass';
  /** The mini banner: one compact row, no labels and no "Check in with" line. */
  lockScreenMini: boolean;
  /** Check-in order shared by the Home preview and the Lock Screen Live Activity. */
  activityPresetOrder: string[];
  /** Add a button to the Lock Screen banner that calls the reminder's person. */
  activityCallButton: boolean;
  /**
   * Add a button that opens Messages to your person with nothing filled in: a plain text, not
   * a check-in, so it isn't recorded and leaves the banner as it is.
   */
  activityTextButton: boolean;
  /** Notify "Let Sarah know you're home" on reaching a remembered place, once the banner's gone. */
  arrivalNotifications: boolean;
  /** One notification after you leave somewhere, when the Lock Screen banner can't start. */
  bannerFallbackNotifications: boolean;
  /** When vacation mode ends by itself (ms since 1970). 0: when it's turned off. */
  pausedUntil: number;
  /**
   * After Homebound, keep the banner up with your check-ins. Off: it goes, and comes back with
   * just Home when you get there.
   */
  keepBannerAfterHomebound: boolean;
  /** After a check-in, stay in Arrive (with a confirmation) instead of opening Messages. */
  stayInArriveAfterCheckIn: boolean;
  /**
   * Vacation mode: pauses the Lock Screen banner (Smart Check-In) and notifications, until
   * pausedUntil. Check-ins still work.
   */
  vacationMode: boolean;
  /** How many days vacation mode lasts when it's turned on. 0: until it's turned off. */
  vacationDays: number;
  onboardingDone: boolean;
  theme: 'system' | 'light' | 'dark';
};
// photo is a data URI (iOS) or content URI (Android) copied from the chosen contact.
export type Person = {
  id: string;
  name: string;
  phone: string;
  photo?: string;
  /**
   * Also uses Arrive and is paired with this phone for Smart Reminders. At most one person.
   * Everyone else is an ordinary recipient: check-ins, shortcuts and place reminders all work
   * the same without Arrive on their phone.
   */
  smartPaired?: boolean;
};
export type ComposerResult = 'sent' | 'cancelled' | 'unknown';
export type HistoryEntry = {
  id: string;
  recipientName: string;
  presetName: string;
  icon: IconName;
  color: Accent;
  preparedText: string;
  timestamp: string;
  status: Exclude<ComposerResult, 'cancelled'>;
};
export type Visit = {
  inside: boolean;
  lastAction: number;
  exitedAt: number;
  visitId: string;
  reminderId?: string;
};
export const initialPreferences: Preferences = {
  defaultRecipient: '',
  defaultPreset: '',
  defaultMessage: "Hey, I'm here now! ❤️",
  reminderMinutes: 1,
  smartCheckIn: true,
  activeDays: [0, 1, 2, 3, 4, 5, 6],
  departureReminders: true,
  comingMessage: 'Coming home now ❤️',
  leavingMessage: '',
  smartReminders: false,
  lockScreenReminder: true,
  lockScreenStyle: 'soft',
  lockScreenMini: false,
  activityPresetOrder: [],
  activityCallButton: true,
  activityTextButton: true,
  arrivalNotifications: true,
  bannerFallbackNotifications: true,
  pausedUntil: 0,
  stayInArriveAfterCheckIn: false,
  keepBannerAfterHomebound: false,
  vacationMode: false,
  vacationDays: 7,
  onboardingDone: false,
  theme: 'system',
};
export const initialPresets: Preset[] = [
  {
    id: 'elsewhere',
    name: 'Other',
    icon: 'pin',
    color: 'rose',
    message: "I've arrived safely! ❤️",
    favorite: true,
  },
  {
    id: 'work',
    name: 'Work',
    icon: 'work',
    color: 'lavender',
    message: "I've arrived at work! Talk later ❤️",
    favorite: true,
  },
  {
    id: 'grocery',
    name: 'Grocery',
    icon: 'grocery',
    color: 'sky',
    message: 'Made it to the store! Need anything? 🛒',
    favorite: true,
  },
  {
    id: 'home',
    name: 'Home',
    icon: 'home',
    color: 'stone',
    message: 'Hey, just got home! ❤️',
  },
  { id: 'gym', name: 'Gym', icon: 'gym', color: 'mint', message: "I've arrived at the gym! 💪" },
  {
    id: 'coffee',
    name: 'Coffee',
    icon: 'coffee',
    color: 'cream',
    message: 'Made it to the coffee shop! ☕',
  },
].map((p, order) => ({
  ...p,
  color: p.color as Accent,
  icon: p.icon as IconName,
  favorite: p.favorite ?? false,
  recipientId: '',
  order,
}));
/**
 * Onboarding's starter check-ins, in the order they're offered. Work and Grocery come chosen
 * (STARTER_PICKS); the rest are a tap away. Work, Grocery, Gym and Coffee are the original
 * defaults, with the same words.
 */
const starter = (
  id: string,
  name: string,
  icon: IconName,
  color: Accent,
  message: string,
): Preset => ({ id, name, icon, color, message, recipientId: '', favorite: false, order: 0 });
const original = (id: string) => initialPresets.find((p) => p.id === id)!;
export const starterChoices: Preset[] = [
  original('work'),
  original('grocery'),
  starter('school', 'School', 'school', 'peach', 'Made it to school! 📚'),
  original('gym'),
  original('coffee'),
  starter('friends', 'Friend’s', 'friends', 'lavender', 'Made it to my friend’s place! ❤️'),
  starter('church', 'Church', 'church', 'cream', 'Made it to church! 🙏'),
  starter('park', 'Park', 'park', 'mint', 'Made it to the park! 🌳'),
  starter('daycare', 'Daycare', 'baby', 'rose', 'Made it to daycare! 👶'),
];
export const STARTER_PICKS = ['work', 'grocery'];
