import React, { useState, useMemo, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { PropertyListing, BookingRecord, UserRole, UserProfile, ListingAvailability, PlatformSettings } from './types/marketplace';
import { Header } from './components/Header';
import { setAppBadge, clearAppBadge, autoEnableNotifications, isStandalone, syncUserPushSubscription, sendBackgroundWebPush } from './utils/pwa';
import { 
  saveRegisteredUser, 
  saveRegisteredUserAsync, 
  isBookingForUser, 
  getMyDeviceBookingIds, 
  recordMyDeviceBookingId, 
  clearMyDeviceBookingIds, 
  getNotifiedBookingIds, 
  recordNotifiedBookingId, 
  getNotifiedDeclinedBookingIds, 
  recordNotifiedDeclinedBookingId, 
  getNotifiedAgentBookingIds, 
  recordNotifiedAgentBookingId,
  syncSingleUserProfile,
  mapDbToUserProfile,
  normalizePhoneNumber,
  normalizeEmail,
  getDeletedUserIds,
  unrecordDeletedUserId,
  unrecordDeletedUser,
  isDeletedUserRecord,
  recordDeletedUser,
  findUserByCredential,
  findUserByCredentialAsync,
  resolveUserPersona
} from './utils/userRegistry';
import { isLocalUrl } from './utils/environment';
import { PropertyFeed } from './components/Feed/PropertyFeed';
import { FilterBar } from './components/Feed/FilterBar';
import { matchesLocation } from './utils/locationMatcher';
import { statesMatch } from './data/nigeriaLocations';
import {
  recordSearchEngagement,
  recordListingEngagement,
  matchesListingInterests,
  matchesJobInterests,
} from './utils/userInterests';
import { isListingVisibleInPublicFeed, getListingLifecycleInfo } from './utils/listingLifecycle';
import { AgentDashboard } from './components/Agent/AgentDashboard';
import { FALLBACK_PROPERTY_IMAGES } from './utils/mediaStorage';
import { UserDashboard } from './components/User/UserDashboard';
import { BecomeAgentModal } from './components/User/BecomeAgentModal';
import { SignupModal } from './components/User/SignupModal';
import { getPendingEmailOTP, clearPendingEmailOTP } from './services/emailVerificationService';
import { MyPassesModal } from './components/Pass/MyPassesModal';
import { NotificationsModal } from './components/Notifications/NotificationsModal';
import { UserProfileModal } from './components/Profile/UserProfileModal';
import { InspectionBookingModal } from './components/Booking/InspectionBookingModal';
import { AdvertStory } from './data/mockAdverts';
import { loadAllAdverts, saveAdvert, removeAdvert, subscribeToAdvertChanges, getDeletedAdvertIds, SYSTEM_DEMO_ADVERT_IDS, mapDbToAdvert } from './services/adService';
import { PostAdModal } from './components/Feed/PostAdModal';
import { PartnerAdSubmissionModal } from './components/Adverts/PartnerAdSubmissionModal';
import { AdvertiserAuthModal } from './components/Advertiser/AdvertiserAuthModal';
import { getActiveAdvertiser } from './services/advertiserAuthService';
import { DesktopAdvertSidebar } from './components/Feed/DesktopAdvertSidebar';
import { JobsFeed } from './components/Jobs/JobsFeed';
import { JobsDashboard } from './components/Jobs/JobsDashboard';
import { JobAgentDashboard } from './components/Jobs/JobAgentDashboard';
import { PushNotificationBanner, PushNotificationData } from './components/Notifications/PushNotificationBanner';
import { recordNotificationInInbox, shouldProcessNotificationEvent } from './services/notificationService';
import { UnlockedContactSheet } from './components/Booking/UnlockedContactSheet';
import { CustomConfirmModal } from './components/UI/CustomConfirmModal';
import { PWAInstallBanner } from './components/UI/PWAInstallBanner';
import { Clock } from 'lucide-react';

// Code-split heavy isolated portals (Partner Portal) to minimize initial bundle payload
const PartnerPortalPage = lazy(() =>
  import('./components/Partner/PartnerPortalPage').then(m => ({ default: m.PartnerPortalPage }))
);

const SectionLoadingFallback: React.FC<{ label?: string }> = ({ label = 'Loading...' }) => (
  <div className="flex-1 w-full min-h-[50vh] flex flex-col items-center justify-center p-6 text-center animate-fade-in">
    <div className="w-8 h-8 border-2 border-slate-200 border-t-[#000004] rounded-full animate-spin mb-3" />
    <p className="text-xs font-semibold text-[#70798C] tracking-wide">{label}</p>
  </div>
);
import { 
  isSuperAdminAuthenticated, 
  getActiveAdminUser, 
  logoutAdminSession, 
  DEFAULT_SUPER_ADMIN_USER,
  OFFICIAL_ADMIN_EMAIL,
  verifyAdminSessionWithSupabase,
  isElvisSuperAdmin,
  ADMIN_INACTIVITY_LIMIT_MS,
  ADMIN_INACTIVITY_WARNING_MS,
  updateAdminLastActivity,
  getAdminLastActivity,
  isAdminSessionExpired,
  getAndClearAdminExpiredNotice
} from './services/adminAuthService';
import { getPlatformSettings, fetchPlatformSettingsAsync } from './services/adminService';
import { fetchAllListings, saveNewListing, updateListing, deleteListing, updateAvailability, confirmFreshness, getDeletedListingIds, recordDeletedListingId } from './services/listingService';
import { fetchAllBookings, saveNewBooking, updateBookingStatus, deleteBooking, getSavedLocalBookingsList, mapListingsRowToBooking } from './services/bookingService';
import { fetchAllJobApplications, getAllJobs } from './services/jobService';
import { supabase, isSupabaseConfigured, getSupabaseClient, invalidateCache } from './utils/supabaseClient';
import { broadcastRealtimeEvent, subscribeToRealtimeEvents } from './services/realtimeSync';
import { playNotificationSound, showDeviceNotification, requestDeviceNotificationPermission } from './utils/realtimeNotifications';
import {
  sendInspectionRequestToAgentEmail,
  sendInspectionSubmittedToTenantEmail,
  sendInspectionResponseToTenantEmail,
  notifyRegisteredUsersOfNewPropertyListing,
} from './services/transactionalEmailService';

const NOTIFIED_NEW_LISTINGS_KEY = 'setlla_notified_new_listings_v1';
const NOTIFIED_NEW_JOBS_KEY = 'setlla_notified_new_jobs_v1';

function getStoredNotifiedSet(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function hasNotifiedItem(storageKey: string, id: string): boolean {
  return getStoredNotifiedSet(storageKey).has(id);
}

function recordNotifiedItem(storageKey: string, id: string): void {
  try {
    const next = Array.from(getStoredNotifiedSet(storageKey));
    if (!next.includes(id)) {
      next.push(id);
      localStorage.setItem(storageKey, JSON.stringify(next.slice(-200)));
    }
  } catch {}
}

// Guest Profile for new, unauthenticated visitors
const GUEST_USER: UserProfile = {
  id: '',
  fullName: '',
  email: '',
  phone: '',
  state: 'Delta State',
  city: 'Asaba',
  preferredPropertyType: 'Bedseater',
  isVerifiedTenant: false,
  isAgent: false,
  savedListingIds: [],
  createdAt: '',
};

// Master Platform Administrator Profile for Super Admin (Elvis)
const ADMIN_USER: UserProfile = {
  id: 'DT-ADMIN-ELVIS',
  fullName: 'Elvis',
  email: 'admin@setlla.com',
  phone: '0907 705 6351',
  agencyName: 'Setlla Administration',
  companyName: 'Setlla Executive Office',
  state: 'Delta State',
  city: 'Asaba',
  isVerifiedTenant: false,
  isAgent: true, // Admin is seen as an agent/employer with upper-level access
  isAdmin: true,
  isSuperAdmin: true,
  kycStatus: 'verified',
  savedListingIds: [],
  createdAt: '2026-09-01T08:00:00.000Z',
};

interface InitialNavState {
  role: UserRole;
  view: 'dashboard' | 'feed' | 'partner';
  openPasses: boolean;
}

/**
 * Resolves the initial navigation state upon page load or browser refresh.
 * Preserves the exact view the user or agent was on (Explore, Agent Portal, Dashboard, Passes, Partner Portal)
 * so every page refresh stays on the same page instead of resetting.
 */
function resolveInitialNavState(isUserAgent: boolean, isUserAdmin: boolean = false): InitialNavState {
  if (typeof window === 'undefined') {
    return { role: isUserAdmin ? 'admin' : isUserAgent ? 'agent' : 'tenant', view: 'feed', openPasses: false };
  }

  const hash = typeof window !== 'undefined' ? window.location.hash.toLowerCase() : '';
  const pathname = typeof window !== 'undefined' ? (window.location.pathname || '').toLowerCase() : '';
  const search = typeof window !== 'undefined' ? (window.location.search || '').toLowerCase() : '';
  const savedRole = (localStorage.getItem('setlla_active_role') || localStorage.getItem('deltarent_active_role')) as UserRole | null;
  const savedView = (localStorage.getItem('setlla_active_view') || localStorage.getItem('deltarent_active_view')) as ('dashboard' | 'feed' | 'partner') | null;

  // 1. Explicit Routing (e.g. #/partner, ?view=partner, #/admin, #/agent, #/dashboard, #/explore, #/inspections)
  if (
    hash.includes('partner') || 
    hash.includes('advertise') || 
    hash.includes('advertiser') || 
    pathname.includes('/partner') || 
    pathname.includes('/advertise') || 
    pathname.includes('/advertiser') ||
    search.includes('partner') ||
    search.includes('advertise')
  ) {
    return { role: 'tenant', view: 'partner', openPasses: false };
  }
  if (hash.includes('admin') || pathname.includes('/admin') || search.includes('admin')) {
    if (typeof window !== 'undefined') {
      // Strictly prevent revealing or redirecting to private.setlla.com
      // Silently wipe the admin route and keep visitors safely on the home explore feed
      try {
        window.history.replaceState(null, '', '/');
      } catch (_) {}
      return { role: 'tenant', view: 'feed', openPasses: false };
    }
  }
  if (hash.includes('agent') || hash.includes('employer')) {
    if (isUserAgent) {
      return { role: 'agent', view: 'feed', openPasses: false };
    }
  }
  if (hash.includes('dashboard')) {
    if (isUserAgent && !hash.includes('jobs')) {
      return { role: 'agent', view: 'feed', openPasses: false };
    }
    return { role: 'tenant', view: 'dashboard', openPasses: false };
  }
  if (hash.includes('explore') || hash.includes('feed') || hash === '#/jobs' || hash === '#jobs') {
    return { role: 'tenant', view: 'feed', openPasses: false };
  }
  if (hash.includes('inspections') || hash.includes('passes')) {
    return { role: 'tenant', view: savedView === 'dashboard' ? 'dashboard' : 'feed', openPasses: true };
  }

  // 2. LocalStorage Persistence (Preserves active page across normal F5 / page reloads)
  if (savedRole === 'admin') {
    return { role: 'tenant', view: 'feed', openPasses: false };
  }
  if (savedRole === 'agent' && isUserAgent) {
    return { role: 'agent', view: 'feed', openPasses: false };
  }
  if (savedRole === 'seeker' || savedRole === 'tenant') {
    return { role: 'tenant', view: savedView === 'dashboard' ? 'dashboard' : 'feed', openPasses: false };
  }

  // 3. Fallback defaults:
  if (isUserAdmin && isSuperAdminAuthenticated() && (hash.includes('admin') || pathname.includes('/admin'))) {
    return { role: 'admin', view: 'feed', openPasses: false };
  }
  if (isUserAgent) {
    return { role: 'agent', view: 'feed', openPasses: false };
  }
  return { role: 'tenant', view: 'feed', openPasses: false };
}

export function App() {
  const [listings, setListings] = useState<PropertyListing[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>(() => getSavedLocalBookingsList());

  // Seamless auto-activation of mobile alerts on user interaction
  useEffect(() => {
    const handleGesture = () => {
      autoEnableNotifications().catch(() => {});
    };

    window.addEventListener('click', handleGesture, { once: true });
    window.addEventListener('touchstart', handleGesture, { once: true });
    return () => {
      window.removeEventListener('click', handleGesture);
      window.removeEventListener('touchstart', handleGesture);
    };
  }, []);

  // Auto-purge any stale mock demo sessions (e.g. Asaba Solar) on client bootstrap
  useEffect(() => {
    try {
      const advUser = localStorage.getItem('setlla_advertiser_user');
      if (advUser) {
        const parsed = JSON.parse(advUser);
        if (
          parsed.id === 'adv-asaba-solar-01' ||
          parsed.email === 'partners@asabasolar.ng' ||
          parsed.companyName?.includes('Asaba Solar')
        ) {
          localStorage.removeItem('setlla_advertiser_auth');
          localStorage.removeItem('setlla_advertiser_user');
        }
      }
    } catch (_) {}
  }, []);

  // Super Admin Authentication State
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => {
    return isSuperAdminAuthenticated();
  });

  const [activeAdminUser, setActiveAdminUser] = useState<UserProfile | null>(() => {
    return getActiveAdminUser();
  });

  const [adminExpiredNotice, setAdminExpiredNotice] = useState<string | null>(() => {
    return getAndClearAdminExpiredNotice();
  });
  const [adminIdleWarning, setAdminIdleWarning] = useState<boolean>(false);

  // User Authentication State (Persisted in localStorage & restored for existing installed users)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    const hash = typeof window !== 'undefined' ? window.location.hash.toLowerCase() : '';
    if (hash.includes('admin')) {
      return isSuperAdminAuthenticated();
    }
    const isAuth = (localStorage.getItem('setlla_auth') || localStorage.getItem('deltarent_auth')) === 'true';
    const saved = localStorage.getItem('setlla_user') || localStorage.getItem('deltarent_user');
    if (isAuth && saved) {
      try {
        const parsed = JSON.parse(saved);
        if (
          parsed.id === 'DT-USR-8492' ||
          parsed.id === 'DT-AGT-9012' ||
          parsed.email === 'chinedu.okafor@gmail.com'
        ) {
          localStorage.removeItem('setlla_auth');
          localStorage.removeItem('deltarent_auth');
          localStorage.removeItem('setlla_user');
          localStorage.removeItem('deltarent_user');
          return false;
        }
      } catch (e) {}
      return true;
    }

    // Auto-restore session for existing registered user on device
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (
          parsed &&
          parsed.id &&
          parsed.id !== 'GUEST_USER' &&
          parsed.id !== 'DT-USR-GUEST' &&
          (parsed.phone || parsed.email)
        ) {
          localStorage.setItem('setlla_auth', 'true');
          return true;
        }
      } catch (_) {}
    }

    return isAuth;
  });

  const [currentUser, setCurrentUser] = useState<UserProfile>(() => {
    const saved = typeof window !== 'undefined' ? (localStorage.getItem('setlla_user') || localStorage.getItem('deltarent_user')) : null;
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.id && parsed.id !== 'GUEST_USER' && parsed.id !== 'DT-USR-GUEST') {
          const email = (parsed?.email || '').toLowerCase().trim();
          if (email === 'admin@setlla.com' || parsed?.id === 'DT-ADMIN-ELVIS') {
            return {
              ...parsed,
              email: 'admin@setlla.com',
              isAdmin: true,
              isSuperAdmin: true,
              isAgent: true,
              kycStatus: 'verified',
              persona: 'admin',
            };
          }
          // Strip any stale localStorage auto-admin flags for non-admin accounts (e.g. DT-AGT-7709)
          if (parsed?.id === 'DT-AGT-7709' || (parsed?.persona && parsed.persona !== 'admin')) {
            return {
              ...parsed,
              isAdmin: false,
              isSuperAdmin: false,
            };
          }
          return parsed;
        }
      } catch (e) {
        // fallback
      }
    }
    return GUEST_USER;
  });

  // Track booking IDs created on this specific device/session
  const [myDeviceBookingIds, setMyDeviceBookingIds] = useState<Set<string>>(() => getMyDeviceBookingIds());

  // Strict User Isolation: Filter bookings that belong strictly to THIS logged-in user / tenant
  // Ensures one tenant's booking or approval never appears on another tenant's screen or feed card
  const userBookings = useMemo(() => {
    return bookings.filter((b) => isBookingForUser(b, currentUser, myDeviceBookingIds));
  }, [bookings, currentUser, myDeviceBookingIds]);

  // Navigation State Initialization: Resolves from URL Hash or localStorage
  // Ensures refreshing keeps users on their current page (Explore, Agent Portal, Dashboard, Passes)
  const initialNav = useMemo(() => {
    let isAgent = false;
    let isAdmin = false;
    const isAuth = (localStorage.getItem('setlla_auth') || localStorage.getItem('deltarent_auth')) === 'true';
    if (isAuth) {
      const savedUser = localStorage.getItem('setlla_user') || localStorage.getItem('deltarent_user');
      if (savedUser) {
        try {
          const parsed = JSON.parse(savedUser);
          isAgent = Boolean(parsed.isAgent);
          isAdmin = Boolean(parsed.isAdmin || parsed.isSuperAdmin || isElvisSuperAdmin(parsed));
        } catch (_) {}
      }
    }
    return resolveInitialNavState(isAgent, isAdmin);
  }, []);

  const [currentRole, setCurrentRole] = useState<UserRole>(initialNav.role);
  const [userView, setUserView] = useState<'dashboard' | 'feed' | 'partner'>(initialNav.view);
  const [isMyPassesOpen, setIsMyPassesOpen] = useState(initialNav.openPasses);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(() => getPlatformSettings());

  // Realtime Cloud Synchronization for Platform Settings & Ad Pricing across all device screens
  useEffect(() => {
    const handleSettingsUpdate = (e: any) => {
      if (e.detail) {
        setPlatformSettings(e.detail);
      } else {
        setPlatformSettings(getPlatformSettings());
      }
    };

    window.addEventListener('setlla:platform_settings_updated', handleSettingsUpdate);

    // Initial cloud fetch on startup
    fetchPlatformSettingsAsync().then((settings) => {
      if (settings) setPlatformSettings(settings);
    }).catch(() => {});

    // Realtime channel for platform_settings table so mobile and desktop sync instantly
    if (isSupabaseConfigured()) {
      const channel = supabase
        .channel('public:platform_settings_sync')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'platform_settings' },
          () => {
            fetchPlatformSettingsAsync().then((latest) => {
              if (latest) setPlatformSettings(latest);
            }).catch(() => {});
          }
        )
        .subscribe();

      return () => {
        window.removeEventListener('setlla:platform_settings_updated', handleSettingsUpdate);
        supabase.removeChannel(channel);
      };
    }

    return () => {
      window.removeEventListener('setlla:platform_settings_updated', handleSettingsUpdate);
    };
  }, []);

  // Active Room state: 'rentals' (Accommodations) or 'jobs' (Setlla Jobs)
  const [activeRoom, setActiveRoom] = useState<'rentals' | 'jobs'>(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.toLowerCase();
      const search = window.location.search.toLowerCase();
      if (hash.includes('jobs') || search.includes('jobs')) return 'jobs';
      const saved = localStorage.getItem('setlla_active_room');
      if (saved === 'jobs' || saved === 'rentals') return saved;
    }
    return 'rentals';
  });

  const handleRoomChange = useCallback((room: 'rentals' | 'jobs') => {
    setActiveRoom(room);
    try {
      localStorage.setItem('setlla_active_room', room);
    } catch (_) {}

    // Determine target hash for the new room, preserving the user's active sub-view and role
    if (typeof window !== 'undefined') {
      const targetHash = userView === 'partner'
        ? '#/partner'
        : userView === 'dashboard'
        ? (room === 'jobs' ? '#/jobs/dashboard' : '#/dashboard')
        : currentRole === 'admin'
        ? '#/admin'
        : room === 'jobs'
        ? (currentRole === 'agent' ? '#/jobs/agent' : '#/jobs')
        : currentRole === 'agent'
        ? '#/agent'
        : '#/explore';

      if (window.location.hash !== targetHash) {
        history.replaceState(null, '', targetHash);
      }
    }
  }, [userView, currentRole]);

  // Ensure Elvis is always elevated to Super Administrator with complete authority (admin + agent + employer)
  useEffect(() => {
    if (currentUser && currentUser.id !== 'GUEST_USER' && isElvisSuperAdmin(currentUser)) {
      if (
        !currentUser.isAdmin ||
        !currentUser.isSuperAdmin ||
        currentUser.persona !== 'admin' ||
        !currentUser.isAgent
      ) {
        const elevated: UserProfile = {
          ...currentUser,
          isAdmin: true,
          isSuperAdmin: true,
          persona: 'admin',
          isAgent: true,
          agencyName: currentUser.agencyName || 'Setlla Administration',
          companyName: currentUser.companyName || 'Setlla Executive Office',
        };
        setCurrentUser(elevated);
        try {
          localStorage.setItem('setlla_user', JSON.stringify(elevated));
          localStorage.setItem('deltarent_user', JSON.stringify(elevated));
        } catch (_) {}
      }
    }
  }, [currentUser]);

  // Live Account Verification: Continuously verifies that the logged-in session genuinely exists in the cloud database.
  // If the user was deleted by administrator from private.setlla.com, or does not exist in the central database, or was suspended,
  // immediately purge the session from this device so ghost accounts can NEVER remain logged in!
  useEffect(() => {
    if (!currentUser || !currentUser.id || currentUser.id === 'GUEST_USER' || currentUser.id === 'DT-USR-GUEST' || isElvisSuperAdmin(currentUser)) {
      return;
    }

    let isMounted = true;
    const verifyUserSession = async () => {
      if (!isSupabaseConfigured()) return;
      try {
        const client = getSupabaseClient();
        if (client) {
          const userFilters: string[] = [`id.eq.${currentUser.id}`];
          if (currentUser.email) {
            userFilters.push(`email.eq.${currentUser.email.toLowerCase().trim()}`);
          }
          if (currentUser.phone) {
            userFilters.push(`phone.eq.${currentUser.phone.trim()}`);
          }

          const { data, error } = await client
            .from('platform_users')
            .select('id, is_suspended')
            .or(userFilters.join(','))
            .maybeSingle();

          if (!error && isMounted) {
            if (data?.is_suspended === true) {
              console.warn('[App] User account was suspended. Purging session from device...');
              handleSignOut();
            } else if (!data) {
              // If missing from platform_users, verify with active Supabase auth session:
              // If genuinely authenticated, self-heal to platform_users rather than kicking the user out!
              const { data: sess } = await supabase.auth.getSession();
              if (sess?.session?.user) {
                saveRegisteredUserAsync(currentUser, { allowReRegistration: true }).catch(() => {});
              } else {
                console.warn('[App] User account does not exist in platform database. Purging stale session...');
                handleSignOut();
              }
            }
          }
        }
      } catch (_) {}
    };

    verifyUserSession();

    return () => {
      isMounted = false;
    };
  }, [currentUser.id, currentUser.email]);

  // 1. Keep active view, role & room in sync with localStorage and URL Hash on every navigation
  useEffect(() => {
    try {
      localStorage.setItem('setlla_active_role', currentRole);
      localStorage.setItem('setlla_active_view', userView);
      localStorage.setItem('setlla_active_room', activeRoom);
    } catch (_) {}

    const targetHash = userView === 'partner'
      ? '#/partner'
      : currentRole === 'admin'
      ? '#/admin'
      : activeRoom === 'jobs'
      ? (currentRole === 'agent' ? '#/jobs/agent' : userView === 'dashboard' ? '#/jobs/dashboard' : '#/jobs')
      : currentRole === 'agent'
      ? '#/agent'
      : userView === 'dashboard'
      ? '#/dashboard'
      : '#/explore';

    if (window.location.hash !== targetHash) {
      history.replaceState(null, '', targetHash);
    }
  }, [currentRole, userView, activeRoom]);

  // 2. Support browser Back/Forward navigation seamlessly via hashchange
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.toLowerCase();
      if (hash.includes('jobs')) {
        setActiveRoom('jobs');
        if (hash.includes('agent') || hash.includes('employer')) {
          setCurrentRole('agent');
        } else if (hash.includes('dashboard')) {
          setCurrentRole('tenant');
          setUserView('dashboard');
        } else {
          // #/jobs or #/jobs/explore
          setCurrentRole('tenant');
          setUserView('feed');
        }
      } else if (hash.includes('partner') || hash.includes('advertise') || hash.includes('advertiser')) {
        setUserView('partner');
      } else if (hash.includes('admin')) {
        setCurrentRole('admin');
        setUserView('feed');
      } else if (hash.includes('agent')) {
        setActiveRoom('rentals');
        setCurrentRole('agent');
        setUserView('dashboard');
      } else if (hash.includes('dashboard')) {
        setActiveRoom('rentals');
        if (currentUser.isAgent) {
          setCurrentRole('agent');
        } else {
          setCurrentRole('tenant');
          setUserView('dashboard');
        }
      } else if (hash.includes('inspections') || hash.includes('passes')) {
        setIsMyPassesOpen(true);
      } else if (hash.includes('explore') || hash.includes('feed') || hash.includes('rentals')) {
        setActiveRoom('rentals');
        setCurrentRole('tenant');
        setUserView('feed');
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [currentUser.isAgent]);

  // Data Synchronizer: fetches active listings, inspection bookings, adverts & settings on startup
  const [hasMoreServerListings, setHasMoreServerListings] = useState(false);
  const serverOffsetRef = useRef(0);
  const SERVER_BATCH_SIZE = 50;

  const syncLatestData = useCallback(async () => {
    try {
      const [fetchedListings, fetchedBookings, fetchedAdverts, fetchedSettings] = await Promise.all([
        fetchAllListings({ limit: SERVER_BATCH_SIZE, offset: 0 }),
        fetchAllBookings(),
        loadAllAdverts(),
        fetchPlatformSettingsAsync(),
      ]);

      if (fetchedListings && fetchedListings.length > 0) {
        setListings(fetchedListings);
        serverOffsetRef.current = SERVER_BATCH_SIZE;
        setHasMoreServerListings(fetchedListings.length >= SERVER_BATCH_SIZE);
      } else {
        setHasMoreServerListings(false);
      }
      if (Array.isArray(fetchedBookings)) {
        setBookings(fetchedBookings);
      }
      if (fetchedAdverts && fetchedAdverts.length > 0) {
        setAdverts(fetchedAdverts);
      }
      if (fetchedSettings) {
        setPlatformSettings(fetchedSettings);
      }

      // If user is signed in, sync only their own single profile securely (never downloads all users)
      if (currentUser.id && currentUser.id !== 'GUEST_USER' && currentUser.id !== 'DT-USR-GUEST') {
        const profile = await syncSingleUserProfile(currentUser.id);
        if (profile) {
          if (profile.isSuspended && !isElvisSuperAdmin(currentUser)) {
            handleSignOut();
            return;
          }
          const isAdmin = Boolean(
            profile.isAdmin || 
            profile.isSuperAdmin || 
            isElvisSuperAdmin(profile as any)
          );
          setCurrentUser((prev) => ({ 
            ...prev, 
            ...profile,
            isAdmin,
            isSuperAdmin: Boolean(profile.isSuperAdmin || isElvisSuperAdmin(profile as any)),
            ...(isAdmin ? { isAgent: true, kycStatus: 'verified', isVerifiedTenant: false } : {})
          }));
        }
      }
    } catch (err) {
      console.warn('[Setlla Sync] Background refresh notice:', err);
    }
  }, [currentUser.id]);

  // Incremental server batch loader triggered when user scrolls near the end of the feed
  const handleLoadMoreListings = useCallback(async () => {
    if (!hasMoreServerListings) return false;
    try {
      const nextBatch = await fetchAllListings({
        limit: SERVER_BATCH_SIZE,
        offset: serverOffsetRef.current,
      });
      if (nextBatch && nextBatch.length > 0) {
        serverOffsetRef.current += SERVER_BATCH_SIZE;
        let addedCount = 0;
        setListings((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const uniqueNew = nextBatch.filter((item) => !existingIds.has(item.id));
          addedCount = uniqueNew.length;
          return uniqueNew.length > 0 ? [...prev, ...uniqueNew] : prev;
        });
        const more = addedCount > 0 && nextBatch.length >= SERVER_BATCH_SIZE;
        setHasMoreServerListings(more);
        return more;
      } else {
        setHasMoreServerListings(false);
        return false;
      }
    } catch (err) {
      console.warn('[Setlla Pagination] Failed to load next batch:', err);
      setHasMoreServerListings(false);
      return false;
    }
  }, [hasMoreServerListings]);

  // Sync once on app mount and when network connectivity returns (no continuous loop polling)
  useEffect(() => {
    syncLatestData();

    const handleOnline = () => {
      syncLatestData();
    };

    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, [syncLatestData]);

  const [savedPropertyIds, setSavedPropertyIds] = useState<string[]>(() => {
    const isAuth = (localStorage.getItem('setlla_auth') || localStorage.getItem('deltarent_auth')) === 'true';
    if (!isAuth) return [];
    const saved = localStorage.getItem('setlla_user') || localStorage.getItem('deltarent_user');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return parsed.savedListingIds || [];
      } catch (e) {}
    }
    return [];
  });

  // Filter state
  const [selectedCity, setSelectedCity] = useState('All Delta Cities');
  const [selectedType, setSelectedType] = useState('All Property Types');
  const [selectedState, setSelectedState] = useState(
    () => currentUser?.operatingState || currentUser?.state || 'Delta State'
  );
  const [maxRent, setMaxRent] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');

  // Keep feed state filter synced with the signed-in user's registered state
  useEffect(() => {
    if (currentUser?.id && currentUser.id !== 'GUEST_USER' && currentUser.id !== 'DT-USR-GUEST') {
      const userState = currentUser.operatingState || currentUser.state;
      if (userState) {
        setSelectedState(userState);
        setSelectedCity('All Delta Cities');
      }
    }
  }, [currentUser?.id, currentUser?.operatingState, currentUser?.state]);

  // Track user search & filter engagements and keep Web Push interests synced
  useEffect(() => {
    const timer = setTimeout(() => {
      recordSearchEngagement({
        city: selectedCity,
        propertyType: selectedType,
        query: searchQuery,
        maxRent,
      });
      if (currentUser?.id && currentUser.id !== 'GUEST_USER' && currentUser.id !== 'DT-USR-GUEST') {
        syncUserPushSubscription(currentUser, resolveUserPersona(currentUser)).catch(() => {});
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [selectedCity, selectedType, searchQuery, maxRent, currentUser]);

  // Modals & Navigation state
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isBecomeAgentOpen, setIsBecomeAgentOpen] = useState(false);
  const [isAdvertiserAuthOpen, setIsAdvertiserAuthOpen] = useState(false);

  // Visiting users land cleanly on the listings feed. The modal only opens when engaging with primary actions (e.g. Book Inspection) or clicking Sign In / Create Account.
  const [isSignupOpen, setIsSignupOpen] = useState<boolean>(false);

  // Ensure signup modal is immediately dismissed whenever in Admin or Partner mode
  useEffect(() => {
    if (currentRole === 'admin' || isAdminAuthenticated || userView === 'partner') {
      setIsSignupOpen(false);
      setSignupNotice(null);
    }
  }, [currentRole, isAdminAuthenticated, userView]);

  const [activeModalListing, setActiveModalListing] = useState<PropertyListing | null>(null);
  const [activePushNotification, setActivePushNotification] = useState<PushNotificationData | null>(null);
  const [notificationQueue, setNotificationQueue] = useState<PushNotificationData[]>([]);

  // Unified notification dispatcher: deduplicates events, persists to user's Notification Inbox, and manages the banner queue
  const setPushNotification = useCallback(
    (next: PushNotificationData | null) => {
      if (!next) {
        setNotificationQueue((prevQueue) => {
          if (prevQueue.length > 0) {
            const [head, ...rest] = prevQueue;
            setActivePushNotification(head);
            return rest;
          }
          setActivePushNotification(null);
          return prevQueue;
        });
        return;
      }

      const dedupKey =
        next.eventKey ||
        `${next.type || 'general'}:${next.booking?.id || next.listing?.id || next.title}:${next.body}`;

      if (!shouldProcessNotificationEvent(dedupKey)) {
        return;
      }

      // Persist in the user's Notification & Activity Inbox
      recordNotificationInInbox({
        eventKey: dedupKey,
        title: next.title,
        body: next.body,
        type: next.type || 'general',
        recipientId: currentUser?.id !== 'GUEST_USER' ? currentUser?.id : undefined,
        recipientEmail: currentUser?.email,
        recipientPhone: currentUser?.phone,
        propertyId: next.listing?.id,
        bookingId: next.booking?.id,
        actionLabel: next.actionText,
      });

      setActivePushNotification((currentActive) => {
        if (!currentActive) {
          return next;
        }
        setNotificationQueue((q) => [...q, next]);
        return currentActive;
      });
    },
    [currentUser?.id, currentUser?.email, currentUser?.phone]
  );

  const pushNotification = activePushNotification;

  // Listen for custom 'setlla:trigger-notification' events from Jobs, Adverts & other modules
  useEffect(() => {
    const handleTriggerNotification = (e: Event) => {
      const custom = e as CustomEvent<PushNotificationData>;
      if (custom.detail) {
        setPushNotification(custom.detail);
      }
    };
    window.addEventListener('setlla:trigger-notification', handleTriggerNotification);
    return () => window.removeEventListener('setlla:trigger-notification', handleTriggerNotification);
  }, [setPushNotification]);
  const [unlockedSheetData, setUnlockedSheetData] = useState<{ listing: PropertyListing; booking: BookingRecord } | null>(null);
  const [platformAlertModal, setPlatformAlertModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    badge?: string;
    variant?: 'danger' | 'warning' | 'info' | 'success';
    confirmText?: string;
  } | null>(null);

  // Real-time Push Notifications & Pop-up Alerts across devices and tabs without page reload
  useEffect(() => {
    let isMounted = true;

    // A. Cross-device & cross-tab custom event listener
    const unsubBroadcast = subscribeToRealtimeEvents((event) => {
      if (!isMounted) return;

      if (event.type === 'NEW_BOOKING_REQUEST' && event.booking) {
        const b = event.booking;
        if (!b.id || !b.propertyId || !b.applicantName || !b.applicantPhone || !b.slotTimeWindow) {
          return;
        }
        setBookings((prev) => [b, ...prev.filter((item) => item.id !== b.id)]);

        const targetListing = event.listing || listings.find((p) => p.id === b.propertyId);
        const myNameNorm = (currentUser.fullName || '').trim().toLowerCase();
        const isMyListing =
          Boolean(targetListing) &&
          (targetListing!.agent.id === currentUser.id ||
            (currentUser.phone &&
              targetListing!.agent.phone &&
              normalizePhoneNumber(targetListing!.agent.phone) === normalizePhoneNumber(currentUser.phone)) ||
            (currentUser.email &&
              targetListing!.agent.email &&
              normalizeEmail(targetListing!.agent.email) === normalizeEmail(currentUser.email)) ||
            (myNameNorm &&
              myNameNorm !== 'guest user' &&
              targetListing!.agent.fullName &&
              targetListing!.agent.fullName.trim().toLowerCase() === myNameNorm) ||
            currentUser.isAdmin);
        const isBookingFromSelf = Boolean(
          currentUser.phone &&
            b.applicantPhone &&
            normalizePhoneNumber(currentUser.phone) === normalizePhoneNumber(b.applicantPhone)
        );

        if (!isBookingFromSelf && isMyListing && targetListing) {
          recordNotifiedAgentBookingId(b.id);
          const title = targetListing.title;
          setPushNotification({
            eventKey: `inspection_req_${b.id}`,
            title: 'New Inspection Request',
            body: `${b.applicantName} requested an inspection for "${title}" (${b.slotTimeWindow}).`,
            type: 'inspection_request',
            listing: targetListing,
            booking: b,
            secondaryActionText: 'Approve Slot',
            onSecondaryAction: () => {
              handleAcceptBooking(b.id);
            },
            actionText: 'Review in Agent Portal',
            onAction: () => {
              setCurrentRole('agent');
            },
          });
          showDeviceNotification('New Inspection Request', {
            body: `${b.applicantName} requested an inspection for "${title}" (${b.slotTimeWindow}).`,
          });
          playNotificationSound('alert');
        }
      } else if (event.type === 'BOOKING_ACCEPTED' && event.booking) {
        setBookings((prev) => prev.map((b) => (b.id === event.booking!.id ? event.booking! : b)));

        const targetListing = event.listing || listings.find((p) => p.id === event.booking!.propertyId);
        const isApplicant = isBookingForUser(event.booking, currentUser, myDeviceBookingIds);

        if (isApplicant) {
          recordNotifiedBookingId(event.booking.id);
          const agentName = targetListing?.agent.fullName || 'The Agent';
          setPushNotification({
            eventKey: `inspection_confirmed_${event.booking.id}`,
            title: '🎉 Inspection Approved!',
            body: `${agentName} confirmed your inspection for "${targetListing?.title || 'the property'}". Contact details unlocked!`,
            type: 'inspection_confirmed',
            listing: targetListing,
            booking: event.booking,
            actionText: 'Tap to view unlocked contact details',
            onAction: () => {
              if (targetListing && event.booking) {
                setUnlockedSheetData({ listing: targetListing, booking: event.booking });
              }
            },
          });
          showDeviceNotification('🎉 Inspection Approved!', {
            body: `${agentName} confirmed your inspection. Contact details unlocked!`,
            onClick: () => {
              if (targetListing && event.booking) {
                setUnlockedSheetData({ listing: targetListing, booking: event.booking });
              }
            },
          });
          playNotificationSound('success');
        }
      } else if (event.type === 'BOOKING_REJECTED' && (event.booking || event.bookingId)) {
        const rejectedId = event.booking?.id || event.bookingId;
        const rejectedBooking: BookingRecord | undefined = event.booking || bookings.find((b) => b.id === rejectedId);
        const targetListing = event.listing || (rejectedBooking ? listings.find((p) => p.id === rejectedBooking.propertyId) : undefined);

        setBookings((prev) =>
          prev.map((b) =>
            b.id === rejectedId
              ? { ...b, status: 'REJECTED_BY_AGENT' as const }
              : b
          )
        );

        const isApplicant = rejectedBooking ? isBookingForUser(rejectedBooking, currentUser, myDeviceBookingIds) : false;

        if (isApplicant && rejectedId) {
          recordNotifiedDeclinedBookingId(rejectedId);
          const agentName = targetListing?.agent.fullName || 'The Agent';
          const propTitle = targetListing?.title || 'the property';

          setPushNotification({
            eventKey: `inspection_declined_${rejectedId}`,
            title: '❌ Inspection Request Declined',
            body: `${agentName} was unable to accept your inspection request for "${propTitle}".`,
            type: 'inspection_declined',
            listing: targetListing,
            booking: rejectedBooking,
            actionText: 'Tap to explore other properties',
            onAction: () => {
              setCurrentRole('tenant');
              setUserView('feed');
            },
          });
          showDeviceNotification('❌ Inspection Request Declined', {
            body: `${agentName} was unable to accept your inspection request for "${propTitle}".`,
          });
          playNotificationSound('alert');
        }
      } else if (event.type === 'LISTING_CREATED' && event.listing) {
        setListings((prev) => [event.listing!, ...prev.filter((l) => l.id !== event.listing!.id)]);
        const persona = resolveUserPersona(currentUser);
        const isPropertyAudience = Boolean(currentUser?.id) && (persona === 'tenant' || persona === 'agent');
        const isMine = Boolean(
          currentUser?.id &&
            (event.listing.agent?.id === currentUser.id ||
              (currentUser.email &&
                event.listing.agent?.email &&
                currentUser.email.toLowerCase() === event.listing.agent.email.toLowerCase()))
        );
        const userTargetState =
          selectedState !== 'All States'
            ? selectedState
            : currentUser?.operatingState || currentUser?.state || 'Delta State';
        if (
          !isMine &&
          isPropertyAudience &&
          statesMatch(event.listing.state, userTargetState) &&
          !hasNotifiedItem(NOTIFIED_NEW_LISTINGS_KEY, event.listing.id)
        ) {
          recordNotifiedItem(NOTIFIED_NEW_LISTINGS_KEY, event.listing.id);
          const interestMatch = matchesListingInterests(event.listing);
          const title = interestMatch.matched
            ? `🎯 Match for you in ${event.listing.city}!`
            : `🏡 New Property in ${event.listing.city}!`;
          const body = interestMatch.matched && interestMatch.reason
            ? `"${event.listing.title}" — ${interestMatch.reason}. Tap to view.`
            : `"${event.listing.title}" was just listed. Tap to view.`;
          setPushNotification({
            title,
            body,
            type: 'new_listing',
            listing: event.listing,
            actionText: 'Tap to view in Explore feed',
            onAction: () => {
              setCurrentRole('tenant');
              setUserView('feed');
            },
          });
          showDeviceNotification(title, { body });
          playNotificationSound('info');
        }
      } else if (event.type === 'LISTING_UPDATED' && event.listing) {
        setListings((prev) => prev.map((l) => (l.id === event.listing!.id ? event.listing! : l)));
      } else if (event.type === 'LISTING_DELETED' && event.listingId) {
        setListings((prev) => prev.filter((l) => l.id !== event.listingId));
      } else if ((event.type === 'USER_REGISTERED' || event.type === 'USER_UPDATED') && event.user) {
        if (isDeletedUserRecord(event.user)) return;
        // CRITICAL: Never re-upsert to Supabase or re-broadcast on incoming realtime events!
        // Doing so creates an infinite cross-tab ping-pong loop that resurrects deleted users.
        saveRegisteredUser(event.user, { skipCloudSync: true, skipBroadcast: true });
        if (currentUser.id === event.user.id || (currentUser.phone && event.user.phone && normalizePhoneNumber(currentUser.phone) === normalizePhoneNumber(event.user.phone))) {
          setCurrentUser(event.user);
          localStorage.setItem('setlla_user', JSON.stringify(event.user));
        }
      } else if (event.type === 'USER_DELETED' && event.user) {
        const delUser = event.user;
        // Record deleted account ID tombstone locally and clear phone/email so they can be reused after Super Admin deletion
        if (delUser.id) {
          recordDeletedUser({ id: delUser.id }, false);
        }
        unrecordDeletedUser({ phone: delUser.phone, email: delUser.email });
        const delNormPhone = delUser.phone ? normalizePhoneNumber(delUser.phone) : '';
        const delNormEmail = delUser.email ? normalizeEmail(delUser.email) : '';
        const myNormPhone = currentUser.phone ? normalizePhoneNumber(currentUser.phone) : '';
        const myNormEmail = currentUser.email ? normalizeEmail(currentUser.email) : '';

        const isMe = Boolean(
          (delUser.id && currentUser.id && currentUser.id === delUser.id) ||
          (delNormPhone && myNormPhone && delNormPhone === myNormPhone) ||
          (delNormEmail && myNormEmail && delNormEmail === myNormEmail)
        );

        if (isMe) {
          localStorage.removeItem('setlla_user');
          localStorage.removeItem('deltarent_user');
          localStorage.removeItem('setlla_auth');
          localStorage.removeItem('deltarent_auth');
          sessionStorage.clear();
          setCurrentUser(GUEST_USER);
          setIsAuthenticated(false);
          setPushNotification({
            title: 'Account Deleted',
            body: 'Your Setlla account has been removed by platform administration. For inquiries or further investigation, please contact support@setlla.com.',
            type: 'account_deleted',
            actionText: 'Contact Support: support@setlla.com',
            onAction: () => {
              window.location.href = 'mailto:support@setlla.com?subject=Inquiry%20Regarding%20Deleted%20Setlla%20Account';
            },
          });
        }

        // Clean any listing from deleted agent from state
        setListings((prev) => prev.filter((l) => {
          const ag = l.agent;
          if (!ag) return true;
          if (delUser.id && ag.id === delUser.id) return false;
          if (delNormPhone && ag.phone && normalizePhoneNumber(ag.phone) === delNormPhone) return false;
          if (delNormEmail && ag.email && normalizeEmail(ag.email) === delNormEmail) return false;
          return true;
        }));
      }
    });

    // B. Supabase Postgres Realtime replication listener
    const client = getSupabaseClient();
    if (isSupabaseConfigured() && client) {
      const channel = client
        .channel('setlla_realtime_db_sync')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'listings' },
          (payload) => {
            if (!isMounted) return;
            invalidateCache('listings_');

            const changedRow = (payload.new || payload.old) as any;

            if (payload.eventType === 'DELETE' && payload.old) {
              const oldRow = payload.old as any;
              if (oldRow?.id) {
                recordDeletedListingId(String(oldRow.id));
                setListings((prev) => prev.filter((l) => l.id !== String(oldRow.id)));
              }
            } else if (payload.new) {
              const rowStatus = changedRow?.availability_status || changedRow?.availabilityStatus;
              if (
                changedRow?.id &&
                (rowStatus === 'Deleted' || rowStatus === 'Archived' || rowStatus === 'Inactive' || rowStatus === 'Removed')
              ) {
                recordDeletedListingId(String(changedRow.id));
                setListings((prev) => prev.filter((l) => l.id !== String(changedRow.id)));
              }
            }

            if (changedRow?.property_type === '__JOB_APPLICATION__' || changedRow?.property_type === '__JOB_LISTING__') {
              window.dispatchEvent(new CustomEvent('setlla:job-applications-updated'));

              if (payload.eventType === 'INSERT' && changedRow?.property_type === '__JOB_LISTING__') {
                const jobData = changedRow.fees?._jobData || {};
                const jobId = String(changedRow.id || jobData.id || '');
                const persona = resolveUserPersona(currentUser);
                const isMine = Boolean(
                  currentUser?.id &&
                    (changedRow.agent_id === currentUser.id || jobData.posterId === currentUser.id)
                );
                const userTargetState =
                  selectedState !== 'All States'
                    ? selectedState
                    : currentUser?.operatingState || currentUser?.state || 'Delta State';
                const jobState = changedRow.state || jobData.state || 'Delta State';
                if (
                  Boolean(currentUser?.id) &&
                  persona === 'job_seeker' &&
                  !isMine &&
                  jobId &&
                  statesMatch(jobState, userTargetState) &&
                  !hasNotifiedItem(NOTIFIED_NEW_JOBS_KEY, jobId)
                ) {
                  recordNotifiedItem(NOTIFIED_NEW_JOBS_KEY, jobId);
                  const jobTitle = changedRow.title || jobData.title || 'New Job Opening';
                  const jobCity = changedRow.city || jobData.city || 'Delta State';
                  const company = jobData.companyName || changedRow.agent?.agencyName || 'Verified Employer';
                  const jobMatch = matchesJobInterests({
                    city: jobCity,
                    category: jobData.category,
                    roleType: jobData.roleType,
                    title: jobTitle,
                    summary: jobData.summary,
                  });
                  const notifTitle = jobMatch.matched
                    ? `🎯 Job Match in ${jobCity}!`
                    : `💼 New Job in ${jobCity}!`;
                  const notifBody = jobMatch.matched && jobMatch.reason
                    ? `"${jobTitle}" at ${company} (${jobMatch.reason}). Tap to apply.`
                    : `"${jobTitle}" at ${company} was just posted. Tap to apply.`;
                  setPushNotification({
                    title: notifTitle,
                    body: notifBody,
                    type: 'job_published',
                    actionText: 'Tap to view in Setlla Jobs',
                    onAction: () => {
                      handleRoomChange('jobs');
                    },
                  });
                  showDeviceNotification(notifTitle, { body: notifBody });
                  playNotificationSound('info');
                }
              }

              if (changedRow?.property_type === '__JOB_APPLICATION__') {
                const appData = changedRow.fees?._applicationData;
                const agentInfo = changedRow.agent || {};
                const isMyEmployerApp =
                  (currentUser.id && (appData?.posterId === currentUser.id || agentInfo.id === currentUser.id)) ||
                  (currentUser.email &&
                    ((appData?.posterEmail && normalizeEmail(appData.posterEmail) === normalizeEmail(currentUser.email)) ||
                      (agentInfo.email && normalizeEmail(agentInfo.email) === normalizeEmail(currentUser.email)))) ||
                  (currentUser.phone &&
                    ((appData?.posterPhone && normalizePhoneNumber(appData.posterPhone) === normalizePhoneNumber(currentUser.phone)) ||
                      (agentInfo.phone && normalizePhoneNumber(agentInfo.phone) === normalizePhoneNumber(currentUser.phone))));

                const isSelfApplicant =
                  (currentUser.id && appData?.applicantId === currentUser.id) ||
                  (currentUser.email && appData?.applicantEmail && normalizeEmail(appData.applicantEmail) === normalizeEmail(currentUser.email)) ||
                  (currentUser.phone && appData?.applicantPhone && normalizePhoneNumber(appData.applicantPhone) === normalizePhoneNumber(currentUser.phone));

                if (payload.eventType === 'INSERT' && isMyEmployerApp && !isSelfApplicant && appData) {
                  const eventKey = `employer_job_app_${appData.id || changedRow.id}`;
                  try {
                    const seenRaw = localStorage.getItem('setlla_notified_job_events_v1');
                    const seen: string[] = seenRaw ? JSON.parse(seenRaw) : [];
                    if (!seen.includes(eventKey)) {
                      localStorage.setItem('setlla_notified_job_events_v1', JSON.stringify([eventKey, ...seen].slice(0, 300)));
                    }
                  } catch (_) {}

                  setPushNotification({
                    eventKey,
                    title: 'New job application received',
                    body: `${appData.applicantName} applied for "${appData.jobTitle}" with CV attached.`,
                    type: 'job_application_received',
                    actionText: 'Review Candidate CV',
                    onAction: () => {
                      setActiveRoom('jobs');
                      setCurrentRole('agent');
                    },
                  });
                  playNotificationSound('success');
                  showDeviceNotification('New job application received', {
                    body: `${appData.applicantName} applied for "${appData.jobTitle}". Tap to view their CV.`,
                  });
                } else if (payload.eventType === 'UPDATE' && isSelfApplicant && appData && appData.status && appData.status !== 'submitted') {
                  const eventKey = `applicant_job_status_${appData.id || changedRow.id}_${appData.status}`;
                  try {
                    const seenRaw = localStorage.getItem('setlla_notified_job_events_v1');
                    const seen: string[] = seenRaw ? JSON.parse(seenRaw) : [];
                    if (!seen.includes(eventKey)) {
                      localStorage.setItem('setlla_notified_job_events_v1', JSON.stringify([eventKey, ...seen].slice(0, 300)));
                    }
                  } catch (_) {}

                  const company = appData.companyName || 'The employer';
                  const statusBody =
                    appData.status === 'reviewed'
                      ? `${company} viewed your application for "${appData.jobTitle}".`
                      : appData.status === 'shortlisted'
                      ? `Congratulations! ${company} shortlisted your application for "${appData.jobTitle}".`
                      : `${company} updated the status of your application for "${appData.jobTitle}".`;

                  setPushNotification({
                    eventKey,
                    title: 'Application status update',
                    body: statusBody,
                    type: 'job_status_updated',
                    actionText: 'View My Applications',
                    onAction: () => {
                      setActiveRoom('jobs');
                      setCurrentRole('tenant');
                      setUserView('dashboard');
                    },
                  });
                  playNotificationSound(appData.status === 'shortlisted' ? 'success' : 'info');
                  showDeviceNotification('Application status update', {
                    body: statusBody,
                  });
                }
              }
              return;
            }

            if (changedRow?.property_type === '__INSPECTION_BOOKING__' || Array.isArray(changedRow?.fees?._bookings)) {
              const mappedBooking =
                changedRow?.property_type === '__INSPECTION_BOOKING__'
                  ? mapListingsRowToBooking(changedRow)
                  : null;

              if (mappedBooking) {
                setBookings((prev) => [mappedBooking, ...prev.filter((b) => b.id !== mappedBooking.id)]);
              }

              fetchAllBookings()
                .then((updated) => {
                  if (isMounted && Array.isArray(updated)) {
                    setBookings(updated);
                  }
                })
                .catch(() => {});

              if (mappedBooking && changedRow?.property_type === '__INSPECTION_BOOKING__') {
                const targetListing = listings.find((p) => p.id === mappedBooking.propertyId);
                const myNameNorm = (currentUser.fullName || '').trim().toLowerCase();
                const rowAgentId = changedRow.fees?._agentId || changedRow.agent?.id || targetListing?.agent?.id || '';
                const rowAgentPhone = changedRow.fees?._agentPhone || targetListing?.agent?.phone || '';
                const rowAgentEmail = changedRow.fees?._agentEmail || targetListing?.agent?.email || '';
                const rowAgentName = (
                  changedRow.fees?._agentName ||
                  changedRow.agent?.agencyName ||
                  targetListing?.agent?.fullName ||
                  ''
                )
                  .trim()
                  .toLowerCase();

                const isMyPropertyBooking = Boolean(
                  currentUser.isAdmin ||
                    (currentUser.id && rowAgentId && rowAgentId === currentUser.id) ||
                    (currentUser.phone &&
                      rowAgentPhone &&
                      normalizePhoneNumber(rowAgentPhone) === normalizePhoneNumber(currentUser.phone)) ||
                    (currentUser.email &&
                      rowAgentEmail &&
                      normalizeEmail(rowAgentEmail) === normalizeEmail(currentUser.email)) ||
                    (myNameNorm && myNameNorm !== 'guest user' && rowAgentName && rowAgentName === myNameNorm)
                );

                const isFromMe = Boolean(
                  currentUser.phone &&
                    mappedBooking.applicantPhone &&
                    normalizePhoneNumber(currentUser.phone) === normalizePhoneNumber(mappedBooking.applicantPhone)
                );

                if (
                  (payload.eventType === 'INSERT' ||
                    mappedBooking.status === 'REQUEST_SUBMITTED' ||
                    mappedBooking.status === 'QUEUED') &&
                  isMyPropertyBooking &&
                  !isFromMe &&
                  !getNotifiedAgentBookingIds().has(mappedBooking.id)
                ) {
                  recordNotifiedAgentBookingId(mappedBooking.id);
                  const propTitle = targetListing?.title || changedRow.title || 'Property Listing';

                  setPushNotification({
                    eventKey: `inspection_req_${mappedBooking.id}`,
                    title: 'New Inspection Request',
                    body: `${mappedBooking.applicantName} booked an inspection for "${propTitle}" (${mappedBooking.slotTimeWindow}).`,
                    type: 'inspection_request',
                    listing: targetListing,
                    booking: mappedBooking,
                    secondaryActionText: 'Approve Slot',
                    onSecondaryAction: () => {
                      handleAcceptBooking(mappedBooking.id);
                    },
                    actionText: 'Review in Agent Portal',
                    onAction: () => {
                      setActiveRoom('rentals');
                      setCurrentRole('agent');
                    },
                  });
                  showDeviceNotification('New Inspection Request', {
                    body: `${mappedBooking.applicantName} booked an inspection for "${propTitle}" (${mappedBooking.slotTimeWindow}).`,
                  });
                  playNotificationSound('alert');
                } else if (payload.eventType === 'UPDATE') {
                  const isApplicant = isBookingForUser(mappedBooking, currentUser, myDeviceBookingIds);
                  if (
                    isApplicant &&
                    (mappedBooking.status === 'CONFIRMED_UNLOCKED' || mappedBooking.status === 'APPROVED_CONFIRMED') &&
                    !getNotifiedBookingIds().has(mappedBooking.id)
                  ) {
                    recordNotifiedBookingId(mappedBooking.id);
                    const agentName = targetListing?.agent.fullName || changedRow.fees?._agentName || 'The Agent';
                    const propTitle = targetListing?.title || changedRow.title || 'the property';

                    setPushNotification({
                      eventKey: `inspection_confirmed_${mappedBooking.id}`,
                      title: '🎉 Inspection Approved!',
                      body: `${agentName} confirmed your inspection for "${propTitle}". Contact details unlocked!`,
                      type: 'inspection_confirmed',
                      listing: targetListing,
                      booking: mappedBooking,
                      actionText: 'Tap to view unlocked contact',
                      onAction: () => {
                        if (targetListing) {
                          setUnlockedSheetData({ listing: targetListing, booking: mappedBooking });
                        }
                      },
                    });
                    showDeviceNotification('🎉 Inspection Approved!', {
                      body: `${agentName} confirmed your inspection. Contact details unlocked!`,
                      onClick: () => {
                        if (targetListing) {
                          setUnlockedSheetData({ listing: targetListing, booking: mappedBooking });
                        }
                      },
                    });
                    playNotificationSound('success');
                  } else if (
                    isApplicant &&
                    mappedBooking.status === 'REJECTED_BY_AGENT' &&
                    !getNotifiedDeclinedBookingIds().has(mappedBooking.id)
                  ) {
                    recordNotifiedDeclinedBookingId(mappedBooking.id);
                    const agentName = targetListing?.agent.fullName || changedRow.fees?._agentName || 'The Agent';
                    const propTitle = targetListing?.title || changedRow.title || 'the property';

                    setPushNotification({
                      eventKey: `inspection_declined_${mappedBooking.id}`,
                      title: '❌ Inspection Request Declined',
                      body: `${agentName} was unable to accept your inspection request for "${propTitle}".`,
                      type: 'inspection_declined',
                      listing: targetListing,
                      booking: mappedBooking,
                      actionText: 'Tap to explore other properties',
                      onAction: () => {
                        setCurrentRole('tenant');
                        setUserView('feed');
                      },
                    });
                    showDeviceNotification('❌ Inspection Request Declined', {
                      body: `${agentName} was unable to accept your inspection request for "${propTitle}".`,
                    });
                    playNotificationSound('alert');
                  }
                }
              }

              if (changedRow?.property_type === '__INSPECTION_BOOKING__') {
                return;
              }
            }

            fetchAllListings().then((updated) => {
              if (!isMounted || !updated) return;
              const deletedIds = getDeletedListingIds();
              const nowMs = Date.now();
              setListings((prev) => {
                const updatedIds = new Set(updated.map((l) => l.id));
                const pendingFresh = prev.filter((l) => {
                  if (!l?.id || updatedIds.has(l.id) || deletedIds.has(l.id)) return false;
                  const createdMs = l.createdAt ? new Date(l.createdAt).getTime() : 0;
                  return Boolean(createdMs && nowMs - createdMs < 60000);
                });
                return pendingFresh.length > 0 ? [...pendingFresh, ...updated] : updated;
              });

              if (payload.eventType === 'INSERT' && payload.new) {
                const newRow = payload.new as any;
                if (
                  newRow.property_type === '__JOB_LISTING__' ||
                  newRow.property_type === '__JOB_APPLICATION__' ||
                  String(newRow.id || '').startsWith('job-')
                ) {
                  return;
                }
                const persona = resolveUserPersona(currentUser);
                const isPropertyAudience = Boolean(currentUser?.id) && (persona === 'tenant' || persona === 'agent');
                const isMine = Boolean(
                  currentUser?.id && (newRow.agent_id === currentUser.id || newRow.agentId === currentUser.id)
                );
                const rowId = String(newRow.id || '');
                const userTargetState =
                  selectedState !== 'All States'
                    ? selectedState
                    : currentUser?.operatingState || currentUser?.state || 'Delta State';
                if (
                  !isMine &&
                  isPropertyAudience &&
                  rowId &&
                  statesMatch(newRow.state, userTargetState) &&
                  !hasNotifiedItem(NOTIFIED_NEW_LISTINGS_KEY, rowId)
                ) {
                  recordNotifiedItem(NOTIFIED_NEW_LISTINGS_KEY, rowId);
                  const city = newRow.city || 'Delta State';
                  const title = newRow.title || 'Verified Property';
                  const interestMatch = matchesListingInterests({
                    city,
                    neighborhood: newRow.neighborhood,
                    propertyType: newRow.property_type,
                    title,
                    description: newRow.description,
                    fees: newRow.fees,
                  });
                  const notifTitle = interestMatch.matched
                    ? `🎯 Match for you in ${city}!`
                    : `🏡 New Property in ${city}!`;
                  const notifBody = interestMatch.matched && interestMatch.reason
                    ? `"${title}" — ${interestMatch.reason}. Tap to view.`
                    : `"${title}" was just listed by an agent. Tap to view.`;
                  setPushNotification({
                    title: notifTitle,
                    body: notifBody,
                    type: 'new_listing',
                    actionText: 'Tap to view in Explore',
                    onAction: () => {
                      setCurrentRole('tenant');
                      setUserView('feed');
                    },
                  });
                  showDeviceNotification(notifTitle, { body: notifBody });
                  playNotificationSound('info');
                }
              }
            });
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'bookings' },
          (payload) => {
            if (!isMounted) return;
            fetchAllBookings().then((updated) => {
              if (!isMounted || !updated) return;
              setBookings(updated);

              if (payload.eventType === 'INSERT' && payload.new) {
                const newBookingRow = payload.new as any;
                const bookingId = newBookingRow.id;
                const applicantName = (newBookingRow.applicant_name || newBookingRow.applicantName || '').trim();
                const applicantPhone = (newBookingRow.applicant_phone || newBookingRow.applicantPhone || '').trim();
                const propId = (newBookingRow.property_id || newBookingRow.propertyId || '').trim();
                const slotTime = (newBookingRow.slot_time_window || newBookingRow.slotTimeWindow || '').trim();

                // Strictly require all core booking fields so non-booking events or listing publications never trigger an inspection alert
                if (!bookingId || !propId || !applicantName || !applicantPhone || !slotTime) {
                  return;
                }

                const targetListing = listings.find((p) => p.id === propId);
                if (!targetListing) {
                  return;
                }

                const isMe =
                  currentUser.phone &&
                  applicantPhone &&
                  normalizePhoneNumber(currentUser.phone) === normalizePhoneNumber(applicantPhone);

                const myNameNorm = (currentUser.fullName || '').trim().toLowerCase();
                const isMyListing =
                  targetListing.agent.id === currentUser.id ||
                  (currentUser.phone &&
                    targetListing.agent.phone &&
                    normalizePhoneNumber(targetListing.agent.phone) === normalizePhoneNumber(currentUser.phone)) ||
                  (currentUser.email &&
                    targetListing.agent.email &&
                    normalizeEmail(targetListing.agent.email) === normalizeEmail(currentUser.email)) ||
                  (myNameNorm &&
                    myNameNorm !== 'guest user' &&
                    targetListing.agent.fullName &&
                    targetListing.agent.fullName.trim().toLowerCase() === myNameNorm) ||
                  currentUser.isAdmin;

                if (!isMe && isMyListing) {
                  if (!getNotifiedAgentBookingIds().has(bookingId)) {
                    recordNotifiedAgentBookingId(bookingId);
                    const propTitle = targetListing.title;
                    setPushNotification({
                      eventKey: `inspection_req_${bookingId}`,
                      title: 'New Inspection Request',
                      body: `${applicantName} booked an inspection for "${propTitle}" (${slotTime}).`,
                      type: 'inspection_request',
                      listing: targetListing,
                      secondaryActionText: 'Approve Slot',
                      onSecondaryAction: () => {
                        handleAcceptBooking(bookingId);
                      },
                      actionText: 'Review in Agent Portal',
                      onAction: () => {
                        setCurrentRole('agent');
                      },
                    });
                    showDeviceNotification('New Inspection Request', {
                      body: `${applicantName} booked an inspection for "${propTitle}" (${slotTime}).`,
                    });
                    playNotificationSound('alert');
                  }
                }
              } else if (payload.eventType === 'UPDATE' && payload.new) {
                const updatedRow = payload.new as any;
                const status = updatedRow.status;
                const propId = updatedRow.property_id || updatedRow.propertyId;
                const targetListing = listings.find((p) => p.id === propId);
                const rawPayRef = updatedRow.payment_reference || updatedRow.paymentReference || '';
                const encodedEmail =
                  typeof rawPayRef === 'string' && rawPayRef.startsWith('EMAIL:')
                    ? rawPayRef.slice(6).trim()
                    : undefined;

                const bookingRecord: BookingRecord = {
                  id: updatedRow.id,
                  propertyId: propId,
                  slotId: updatedRow.slot_id || updatedRow.slotId,
                  slotTimeWindow: updatedRow.slot_time_window || updatedRow.slotTimeWindow,
                  slotDate: updatedRow.slot_date || updatedRow.slotDate,
                  applicantName: updatedRow.applicant_name || updatedRow.applicantName || 'Applicant',
                  applicantPhone: updatedRow.applicant_phone || updatedRow.applicantPhone,
                  applicantEmail: updatedRow.applicant_email || updatedRow.applicantEmail || encodedEmail,
                  status: status as any,
                  inspectionFeeAmount: Number(updatedRow.inspection_fee_amount || 0),
                  createdAt: updatedRow.created_at || updatedRow.createdAt || new Date().toISOString(),
                  confirmedAt: updatedRow.confirmed_at || updatedRow.confirmedAt || new Date().toISOString(),
                };

                const isMe = isBookingForUser(bookingRecord, currentUser, myDeviceBookingIds);

                if (isMe && (status === 'CONFIRMED_UNLOCKED' || status === 'APPROVED_CONFIRMED')) {
                  if (!getNotifiedBookingIds().has(bookingRecord.id)) {
                    recordNotifiedBookingId(bookingRecord.id);
                    const agentName = targetListing?.agent.fullName || 'The Agent';
                    const propTitle = targetListing?.title || 'the property';

                    setPushNotification({
                      eventKey: `inspection_confirmed_${bookingRecord.id}`,
                      title: '🎉 Inspection Approved!',
                      body: `${agentName} confirmed your inspection for "${propTitle}". Contact details unlocked!`,
                      type: 'inspection_confirmed',
                      listing: targetListing,
                      booking: bookingRecord,
                      actionText: 'Tap to view unlocked contact',
                      onAction: () => {
                        if (targetListing) {
                          setUnlockedSheetData({ listing: targetListing, booking: bookingRecord });
                        }
                      },
                    });
                    showDeviceNotification('🎉 Inspection Approved!', {
                      body: `${agentName} confirmed your inspection. Contact details unlocked!`,
                      onClick: () => {
                        if (targetListing) {
                          setUnlockedSheetData({ listing: targetListing, booking: bookingRecord });
                        }
                      },
                    });
                    playNotificationSound('success');
                  }
                } else if (isMe && status === 'REJECTED_BY_AGENT') {
                  if (!getNotifiedDeclinedBookingIds().has(bookingRecord.id)) {
                    recordNotifiedDeclinedBookingId(bookingRecord.id);
                    const agentName = targetListing?.agent.fullName || 'The Agent';
                    const propTitle = targetListing?.title || 'the property';

                    setPushNotification({
                      eventKey: `inspection_declined_${bookingRecord.id}`,
                      title: '❌ Inspection Request Declined',
                      body: `${agentName} was unable to accept your inspection request for "${propTitle}".`,
                      type: 'inspection_declined',
                      listing: targetListing,
                      booking: bookingRecord,
                      actionText: 'Tap to explore other properties',
                      onAction: () => {
                        setCurrentRole('tenant');
                        setUserView('feed');
                      },
                    });
                    showDeviceNotification('❌ Inspection Request Declined', {
                      body: `${agentName} was unable to accept your inspection request for "${propTitle}".`,
                    });
                    playNotificationSound('alert');
                  }
                }
              }
            });
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'platform_users' },
          (payload) => {
            if (!isMounted) return;
            if (payload.eventType === 'DELETE' && payload.old) {
              const oldRow = payload.old as any;
              if (oldRow.id) {
                recordDeletedUser({ id: oldRow.id, phone: oldRow.phone, email: oldRow.email }, false);
                if (currentUser.id === oldRow.id) {
                  handleSignOut();
                  return;
                }
              }
            }
            if (payload.new && payload.eventType !== 'DELETE') {
              const updated = mapDbToUserProfile(payload.new);
              if (isDeletedUserRecord(updated)) return;
              if (currentUser.id === updated.id || (currentUser.phone && normalizePhoneNumber(currentUser.phone) === normalizePhoneNumber(updated.phone))) {
                setCurrentUser(updated);
                localStorage.setItem('setlla_user', JSON.stringify(updated));
              }
            }
          }
        )
        .subscribe();

      return () => {
        isMounted = false;
        client.removeChannel(channel);
        unsubBroadcast();
      };
    }

    return () => {
      isMounted = false;
      unsubBroadcast();
    };
  }, [currentUser, myDeviceBookingIds, listings]);

  // Sync Web Push (VAPID) subscription & record last_seen_at for 24h catch-up eligibility
  useEffect(() => {
    if (!currentUser || !currentUser.id || currentUser.id === 'GUEST_USER' || currentUser.id === 'DT-USR-GUEST') {
      return;
    }

    const persona = resolveUserPersona(currentUser);
    const ensurePushAndPresence = () => {
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        autoEnableNotifications()
          .then((perm) => {
            if (perm === 'granted') {
              syncUserPushSubscription(currentUser, persona).catch(() => {});
            }
          })
          .catch(() => {});
      } else {
        syncUserPushSubscription(currentUser, persona).catch(() => {});
      }

      // Throttle last_seen_at cloud heartbeat to once every 30 minutes
      try {
        const pingKey = `setlla_last_seen_ping_${currentUser.id}`;
        const lastPing = Number(localStorage.getItem(pingKey) || 0);
        if (Date.now() - lastPing > 30 * 60 * 1000 && isSupabaseConfigured()) {
          localStorage.setItem(pingKey, String(Date.now()));
          const client = getSupabaseClient();
          const baseKyc = currentUser.kycDocuments && typeof currentUser.kycDocuments === 'object' ? currentUser.kycDocuments : {};
          const prevMeta = (baseKyc as any)._meta || {};
          client
            .from('platform_users')
            .update({
              kyc_documents: {
                ...baseKyc,
                _meta: { ...prevMeta, last_seen_at: new Date().toISOString() },
              },
              updated_at: new Date().toISOString(),
            })
            .eq('id', currentUser.id)
            .then(() => {}, () => {});
        }
      } catch {}
    };

    ensurePushAndPresence();
    window.addEventListener('focus', ensurePushAndPresence);
    return () => window.removeEventListener('focus', ensurePushAndPresence);
  }, [currentUser]);

  // Catch-up Persona Notifications:
  // When a registered Tenant, Agent, or Job Seeker returns to Setlla, surface the latest unseen
  // property listing (for Tenants & Agents) or job vacancy (for Job Seekers) posted in the last 24h.
  useEffect(() => {
    if (!currentUser || !currentUser.id || currentUser.id === 'GUEST_USER' || currentUser.id === 'DT-USR-GUEST') {
      return;
    }

    const persona = resolveUserPersona(currentUser);
    const userTargetState =
      selectedState !== 'All States'
        ? selectedState
        : currentUser?.operatingState || currentUser?.state || 'Delta State';
    const now = Date.now();
    const maxAgeMs = 24 * 60 * 60 * 1000;

    if (persona === 'tenant' || persona === 'agent') {
      const unseenRecent = listings
        .filter((l) => {
          if (!l?.id) return false;
          if (!statesMatch(l.state, userTargetState)) return false;
          const isMine =
            l.agent?.id === currentUser.id ||
            (currentUser.email && l.agent?.email && currentUser.email.toLowerCase() === l.agent.email.toLowerCase());
          if (isMine) return false;
          const createdMs = l.createdAt ? new Date(l.createdAt).getTime() : 0;
          if (!createdMs || now - createdMs > maxAgeMs) return false;
          return !hasNotifiedItem(NOTIFIED_NEW_LISTINGS_KEY, l.id);
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      if (unseenRecent.length > 0) {
        unseenRecent.forEach((l) => recordNotifiedItem(NOTIFIED_NEW_LISTINGS_KEY, l.id));
        const ranked = [...unseenRecent].sort(
          (a, b) => matchesListingInterests(b).score - matchesListingInterests(a).score
        );
        const newest = ranked[0];
        const matchInfo = matchesListingInterests(newest);
        const notifTitle =
          unseenRecent.length > 1
            ? `🏡 ${unseenRecent.length} New Properties in ${newest.state || userTargetState}!`
            : matchInfo.matched
            ? `🎯 Match for you in ${newest.city}!`
            : `🏡 New Property in ${newest.city}!`;
        const notifBody =
          matchInfo.matched && matchInfo.reason
            ? `"${newest.title}" — ${matchInfo.reason}.`
            : `"${newest.title}" (${newest.neighborhood ? `${newest.neighborhood}, ` : ''}${newest.city}) is now available.`;
        setPushNotification({
          eventKey: `catchup_listing_${newest.id}`,
          title: notifTitle,
          body: notifBody,
          type: 'new_listing',
          listing: newest,
          actionText: 'Tap to view in Explore',
          onAction: () => {
            setCurrentRole('tenant');
            setUserView('feed');
          },
        });
        showDeviceNotification(notifTitle, { body: notifBody });
      }
      return;
    }

    if (persona === 'job_seeker') {
      let cancelled = false;
      getAllJobs()
        .then((jobs) => {
          if (cancelled || !Array.isArray(jobs)) return;
          const unseenRecent = jobs
            .filter((j) => {
              if (!j?.id || j.status !== 'active') return false;
              if (!statesMatch(j.state || 'Delta State', userTargetState)) return false;
              const isMine =
                j.posterId === currentUser.id ||
                (currentUser.email && j.posterEmail && currentUser.email.toLowerCase() === j.posterEmail.toLowerCase());
              if (isMine) return false;
              const createdMs = j.createdAt ? new Date(j.createdAt).getTime() : 0;
              if (!createdMs || now - createdMs > maxAgeMs) return false;
              return !hasNotifiedItem(NOTIFIED_NEW_JOBS_KEY, j.id);
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

          if (unseenRecent.length > 0) {
            unseenRecent.forEach((j) => recordNotifiedItem(NOTIFIED_NEW_JOBS_KEY, j.id));
            const newest = unseenRecent[0];
            const notifTitle =
              unseenRecent.length > 1
                ? `💼 ${unseenRecent.length} New Jobs on Setlla Jobs!`
                : `💼 New Job in ${newest.city}!`;
            const notifBody = `"${newest.title}" at ${newest.companyName} is hiring now.`;
            setPushNotification({
              eventKey: `catchup_job_${newest.id}`,
              title: notifTitle,
              body: notifBody,
              type: 'job_published',
              actionText: 'Tap to view in Setlla Jobs',
              onAction: () => {
                handleRoomChange('jobs');
              },
            });
            showDeviceNotification(notifTitle, { body: notifBody });
          }
        })
        .catch(() => {});

      return () => {
        cancelled = true;
      };
    }
  }, [currentUser, listings]);

  // Synchronize dynamic home-screen badge count strictly with THIS user's active inspection passes
  useEffect(() => {
    const activePassesCount = userBookings.filter(
      (b) => b.status === 'CONFIRMED_UNLOCKED' || b.status === 'REQUEST_SUBMITTED' || b.status === 'QUEUED' || b.status === 'ACCEPTED_PENDING_PAYMENT'
    ).length;
    if (activePassesCount > 0) {
      setAppBadge(activePassesCount);
    } else {
      clearAppBadge();
    }
  }, [userBookings]);

  // Persistent Job Application & Status Update Notification Trigger:
  // Guarantees employers get notified of new applications AND applicants get Indeed-style
  // "Application status update — [Company] viewed your application" alerts even if their tab was closed.
  useEffect(() => {
    if (!currentUser || !currentUser.id || currentUser.id === 'GUEST_USER' || currentUser.id === 'DT-USR-GUEST') {
      return;
    }

    let cancelled = false;
    const checkJobApplicationNotifications = async () => {
      try {
        const allApps = await fetchAllJobApplications();
        if (cancelled || !allApps || allApps.length === 0) return;

        const seenRaw = localStorage.getItem('setlla_notified_job_events_v1');
        const seenSet = new Set<string>(seenRaw ? JSON.parse(seenRaw) : []);
        let updatedSeen = false;

        const userEmail = currentUser.email ? normalizeEmail(currentUser.email) : '';
        const userPhone = currentUser.phone ? normalizePhoneNumber(currentUser.phone) : '';

        for (const app of allApps) {
          const isApplicant =
            (currentUser.id && app.applicantId === currentUser.id) ||
            (userEmail && app.applicantEmail && normalizeEmail(app.applicantEmail) === userEmail) ||
            (userPhone && app.applicantPhone && normalizePhoneNumber(app.applicantPhone) === userPhone);

          const isEmployer =
            !isApplicant &&
            Boolean(
              (currentUser.id && app.posterId === currentUser.id) ||
                (userEmail && app.posterEmail && normalizeEmail(app.posterEmail) === userEmail) ||
                (userPhone && app.posterPhone && normalizePhoneNumber(app.posterPhone) === userPhone)
            );

          // 1. Notify Employer of new incoming application
          if (isEmployer) {
            const empEventKey = `employer_job_app_${app.id}`;
            if (!seenSet.has(empEventKey)) {
              seenSet.add(empEventKey);
              updatedSeen = true;
              setPushNotification({
                eventKey: empEventKey,
                title: 'New job application received',
                body: `${app.applicantName} applied for "${app.jobTitle}" with CV attached.`,
                type: 'job_application_received',
                actionText: 'Review Candidate CV',
                onAction: () => {
                  setActiveRoom('jobs');
                  setCurrentRole('agent');
                },
              });
              playNotificationSound('success');
              showDeviceNotification('New job application received', {
                body: `${app.applicantName} applied for "${app.jobTitle}". Tap to review their CV.`,
              });
              break;
            }
          }

          // 2. Notify Applicant when employer views/downloads CV, shortlists, or updates status
          if (isApplicant && app.status && app.status !== 'submitted') {
            const appEventKey = `applicant_job_status_${app.id}_${app.status}`;
            if (!seenSet.has(appEventKey)) {
              seenSet.add(appEventKey);
              updatedSeen = true;
              const company = app.companyName || 'The employer';
              const statusBody =
                app.status === 'reviewed'
                  ? `${company} viewed your application for "${app.jobTitle}".`
                  : app.status === 'shortlisted'
                  ? `Congratulations! ${company} shortlisted your application for "${app.jobTitle}".`
                  : `${company} updated the status of your application for "${app.jobTitle}".`;

              setPushNotification({
                eventKey: appEventKey,
                title: 'Application status update',
                body: statusBody,
                type: 'job_status_updated',
                actionText: 'View My Applications',
                onAction: () => {
                  setActiveRoom('jobs');
                  setCurrentRole('tenant');
                  setUserView('dashboard');
                },
              });
              playNotificationSound(app.status === 'shortlisted' ? 'success' : 'info');
              showDeviceNotification('Application status update', {
                body: statusBody,
              });
              break;
            }
          }
        }

        if (updatedSeen) {
          localStorage.setItem('setlla_notified_job_events_v1', JSON.stringify(Array.from(seenSet).slice(-300)));
        }
      } catch (_) {}
    };

    checkJobApplicationNotifications();
    window.addEventListener('setlla:job-applications-updated', checkJobApplicationNotifications);
    return () => {
      cancelled = true;
      window.removeEventListener('setlla:job-applications-updated', checkJobApplicationNotifications);
    };
  }, [currentUser.id, currentUser.email, currentUser.phone]);

  // Persistent Tenant Notification Trigger:
  // Guarantees the applying tenant receives their celebratory alert & unlocked contact prompt
  // even if their app was closed, offline, or logged out when the agent approved the booking.
  useEffect(() => {
    if (!currentUser) return;

    const notified = getNotifiedBookingIds();
    const unnotifiedConfirmedBooking = userBookings.find(
      (b) =>
        (b.status === 'CONFIRMED_UNLOCKED' || b.status === 'APPROVED_CONFIRMED') &&
        !notified.has(b.id)
    );

    if (unnotifiedConfirmedBooking) {
      recordNotifiedBookingId(unnotifiedConfirmedBooking.id);

      const targetListing = listings.find((p) => p.id === unnotifiedConfirmedBooking.propertyId);
      const agentName = targetListing?.agent.fullName || 'The Agent';
      const propTitle = targetListing?.title || 'the property';

      setPushNotification({
        eventKey: `inspection_confirmed_${unnotifiedConfirmedBooking.id}`,
        title: '🎉 Inspection Approved!',
        body: `${agentName} confirmed your inspection for "${propTitle}". Contact details unlocked!`,
        type: 'inspection_confirmed',
        listing: targetListing,
        booking: unnotifiedConfirmedBooking,
        actionText: 'Tap to view unlocked contact',
        onAction: () => {
          if (targetListing) {
            setUnlockedSheetData({ listing: targetListing, booking: unnotifiedConfirmedBooking });
          }
        },
      });

      playNotificationSound('success');
      showDeviceNotification('🎉 Inspection Approved!', {
        body: `${agentName} confirmed your inspection for "${propTitle}". Contact details unlocked!`,
        onClick: () => {
          if (targetListing) {
            setUnlockedSheetData({ listing: targetListing, booking: unnotifiedConfirmedBooking });
          }
        },
      });
    }
  }, [userBookings, listings, currentUser]);

  // Persistent Tenant Decline Notification Trigger:
  // Ensures applying tenants are notified if an agent declined their request while offline or away
  useEffect(() => {
    if (!currentUser) return;

    const notifiedDeclined = getNotifiedDeclinedBookingIds();
    const unnotifiedDeclinedBooking = userBookings.find(
      (b) => b.status === 'REJECTED_BY_AGENT' && !notifiedDeclined.has(b.id)
    );

    if (unnotifiedDeclinedBooking) {
      recordNotifiedDeclinedBookingId(unnotifiedDeclinedBooking.id);

      const targetListing = listings.find((p) => p.id === unnotifiedDeclinedBooking.propertyId);
      const agentName = targetListing?.agent.fullName || 'The Agent';
      const propTitle = targetListing?.title || 'the property';

      setPushNotification({
        eventKey: `inspection_declined_${unnotifiedDeclinedBooking.id}`,
        title: '❌ Inspection Request Declined',
        body: `${agentName} was unable to accept your inspection request for "${propTitle}".`,
        type: 'inspection_declined',
        listing: targetListing,
        booking: unnotifiedDeclinedBooking,
        actionText: 'Tap to explore other properties',
        onAction: () => {
          setCurrentRole('tenant');
          setUserView('feed');
        },
      });

      playNotificationSound('alert');
      showDeviceNotification('❌ Inspection Request Declined', {
        body: `${agentName} was unable to accept your inspection request for "${propTitle}".`,
      });
    }
  }, [userBookings, listings, currentUser]);

  // Persistent Agent Booking Request Notification Trigger:
  // Guarantees agents receive a pop-up alert & sound for pending booking requests even if their app was closed
  useEffect(() => {
    if (!currentUser) return;

    const notifiedAgentRequests = getNotifiedAgentBookingIds();
    const myNameNorm = (currentUser.fullName || '').trim().toLowerCase();
    const agentListingIds = new Set(
      listings
        .filter(
          (l) =>
            l.agent.id === currentUser.id ||
            (currentUser.phone &&
              l.agent.phone &&
              normalizePhoneNumber(l.agent.phone) === normalizePhoneNumber(currentUser.phone)) ||
            (currentUser.email &&
              l.agent.email &&
              normalizeEmail(l.agent.email) === normalizeEmail(currentUser.email)) ||
            (myNameNorm &&
              myNameNorm !== 'guest user' &&
              l.agent.fullName &&
              l.agent.fullName.trim().toLowerCase() === myNameNorm) ||
            currentUser.isAdmin
        )
        .map((l) => l.id)
    );

    if (agentListingIds.size === 0) return;

    const unnotifiedBooking = bookings.find(
      (b) =>
        b &&
        b.id &&
        b.propertyId &&
        b.applicantName &&
        b.applicantPhone &&
        b.slotTimeWindow &&
        (b.status === 'REQUEST_SUBMITTED' || b.status === 'QUEUED') &&
        agentListingIds.has(b.propertyId) &&
        !notifiedAgentRequests.has(b.id) &&
        normalizePhoneNumber(b.applicantPhone) !== normalizePhoneNumber(currentUser.phone || '')
    );

    if (unnotifiedBooking) {
      const targetListing = listings.find((p) => p.id === unnotifiedBooking.propertyId);
      if (!targetListing) return;

      recordNotifiedAgentBookingId(unnotifiedBooking.id);
      const propTitle = targetListing.title;

      setPushNotification({
        eventKey: `inspection_req_${unnotifiedBooking.id}`,
        title: 'New Inspection Request',
        body: `${unnotifiedBooking.applicantName} requested an inspection for "${propTitle}" (${unnotifiedBooking.slotTimeWindow}).`,
        type: 'inspection_request',
        listing: targetListing,
        booking: unnotifiedBooking,
        secondaryActionText: 'Approve Slot',
        onSecondaryAction: () => {
          handleAcceptBooking(unnotifiedBooking.id);
        },
        actionText: 'Review in Agent Portal',
        onAction: () => {
          setActiveRoom('rentals');
          setCurrentRole('agent');
        },
      });

      playNotificationSound('alert');
      showDeviceNotification('New Inspection Request', {
        body: `${unnotifiedBooking.applicantName} requested an inspection for "${propTitle}" (${unnotifiedBooking.slotTimeWindow}).`,
      });
    }
  }, [bookings, listings, currentUser.id, currentUser.phone, currentUser.email, currentUser.fullName, currentUser.isAgent, currentUser.isAdmin]);

  // Background Wake, Tab Focus, View Switch & Heartbeat Sync:
  // Ensures mobile & desktop devices pull fresh inspection bookings & job applications immediately on open/focus and periodically while active
  useEffect(() => {
    const syncBookingsAndJobs = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      fetchAllBookings()
        .then((freshBookings) => {
          if (Array.isArray(freshBookings)) {
            setBookings(freshBookings);
          }
        })
        .catch(() => {});
      fetchAllJobApplications().catch(() => {});
    };

    syncBookingsAndJobs();

    const intervalId = window.setInterval(syncBookingsAndJobs, 12000);
    window.addEventListener('focus', syncBookingsAndJobs);
    window.addEventListener('online', syncBookingsAndJobs);
    document.addEventListener('visibilitychange', syncBookingsAndJobs);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncBookingsAndJobs);
      window.removeEventListener('online', syncBookingsAndJobs);
      document.removeEventListener('visibilitychange', syncBookingsAndJobs);
    };
  }, [currentRole, isMyPassesOpen, currentUser.id]);

  // Authentication gating & resume booking state
  const [pendingBookingListing, setPendingBookingListing] = useState<PropertyListing | null>(null);
  const [signupNotice, setSignupNotice] = useState<{ title: string; message: string } | null>(null);
  const [signupInitialRole, setSignupInitialRole] = useState<'seeker' | 'agent'>('seeker');
  const [signupInitialMode, setSignupInitialMode] = useState<'signup' | 'login' | 'forgot_password' | 'reset_password'>(() => {
    if (typeof window === 'undefined') return 'signup';
    try {
      const isInstalled = isStandalone() || localStorage.getItem('setlla_pwa_installed') === 'true';
      const hasExistingUsers = Boolean(
        localStorage.getItem('setlla_registered_users') ||
        localStorage.getItem('setlla_user') ||
        localStorage.getItem('setlla_last_email') ||
        localStorage.getItem('setlla_last_phone')
      );
      if (isInstalled || hasExistingUsers) {
        return 'login';
      }
    } catch (_) {}
    return 'signup';
  });

  // Sponsored adverts state - Loaded live from adService (Supabase + active partner campaigns)
  const [adverts, setAdverts] = useState<AdvertStory[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem('setlla_adverts', JSON.stringify(adverts));
    } catch (e) {}
  }, [adverts]);

  // Initial cloud sync on mount: Loads live adverts from Supabase and purges deleted ads on mobile
  useEffect(() => {
    loadAllAdverts().then((freshAds) => {
      if (Array.isArray(freshAds)) {
        setAdverts(freshAds);
      }
    });
  }, []);

  // Subscribe to realtime advert updates across all mobile & desktop devices
  useEffect(() => {
    const unsubscribe = subscribeToAdvertChanges((updatedAdverts) => {
      // Must accept empty array [] so deleted ads immediately vanish from mobile
      if (Array.isArray(updatedAdverts)) {
        setAdverts(updatedAdverts);
      }
    });
    return unsubscribe;
  }, []);

  // Active, admin-approved campaigns to broadcast on the public feed (strictly requires status === 'active')
  const activePublicAdverts = useMemo(() => {
    return adverts.filter(
      (a) =>
        a &&
        a.id &&
        a.advertiserName !== 'Lvis Agency' &&
        a.title !== '3 Bed Room' &&
        a.status === 'active'
    );
  }, [adverts]);

  const [isPostAdOpen, setIsPostAdOpen] = useState(false);
  const [isPartnerPortalOpen, setIsPartnerPortalOpen] = useState(false);

  const handleAddAdvert = (newAd: AdvertStory) => {
    const adForReview: AdvertStory = {
      ...newAd,
      status: 'pending_review',
      isVerified: false,
    };
    setAdverts((prev) => [adForReview, ...prev.filter((a) => a.id !== adForReview.id)]);
    saveAdvert(adForReview).catch((err) => console.warn('[Setlla Adverts] Failed to save ad:', err));
  };

  const handleUpdateAdvert = (updatedAd: AdvertStory) => {
    setAdverts((prev) => prev.map((ad) => (ad.id === updatedAd.id ? updatedAd : ad)));
    saveAdvert(updatedAd).catch((err) => console.warn('[Setlla Adverts] Failed to update ad:', err));
  };

  const handleDeleteAdvert = (advertId: string) => {
    setAdverts((prev) => prev.filter((ad) => ad.id !== advertId));
    removeAdvert(advertId).catch((err) => console.warn('[Setlla Adverts] Failed to remove ad:', err));
  };

  const handleSelectAdvert = (ad: AdvertStory) => {
    // 1. External organization / influencer link
    if (ad.actionType === 'website' || (ad.websiteUrl && !ad.propertyId)) {
      if (ad.websiteUrl) {
        window.open(ad.websiteUrl, '_blank', 'noopener,noreferrer');
        return;
      }
    }

    // 2. Direct property listing on platform
    if (ad.propertyId) {
      const prop = listings.find((l) => l.id === ad.propertyId);
      if (prop) {
        handleOpenBooking(prop);
        return;
      }
    }

    // 3. Direct WhatsApp chat
    if (ad.whatsappNumber) {
      const message = encodeURIComponent(
        `Hello, I saw your verified advert "${ad.headline}" on Setlla. I would like to make an inquiry.`
      );
      window.open(`https://wa.me/${ad.whatsappNumber}?text=${message}`, '_blank');
      return;
    }

    // 4. Phone
    if (ad.phone) {
      window.open(`tel:${ad.phone.replace(/\s+/g, '')}`, '_self');
      return;
    }

    // 5. Fallback link
    if (ad.websiteUrl) {
      window.open(ad.websiteUrl, '_blank', 'noopener,noreferrer');
    }
  };

  // Smart Location & Word-Similarity Filter Logic with 48h-Check / 72h-Lifecycle Engine
  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = listings.filter((item) => {
      // 1. Lifecycle verification: hide listings older than 72h without confirmation, or taken > 24h
      if (!isListingVisibleInPublicFeed(item)) {
        return false;
      }
      // 2. Dynamic location matching (checks state, city, neighborhood, address)
      if (!matchesLocation(item, selectedCity, selectedState)) {
        return false;
      }
      if (selectedType !== 'All Property Types') {
        if (selectedType === 'Others' || selectedType === 'Others (Custom)') {
          const standardTypes = new Set([
            'Self-contain',
            'Single Room',
            'Bedseater',
            '2-Bedroom Flat',
            '3-Bedroom Flat',
            'Duplex / Semi-Detached',
            'Store / Shop',
            'Warehouse / Commercial Space',
          ]);
          if (standardTypes.has(item.propertyType)) {
            return false;
          }
        } else if (selectedType === 'Store / Shop') {
          if (
            item.propertyType !== 'Store / Shop' &&
            item.propertyType !== 'Commercial Shop' &&
            !item.propertyType.toLowerCase().includes('store') &&
            !item.propertyType.toLowerCase().includes('shop')
          ) {
            return false;
          }
        } else if (item.propertyType !== selectedType) {
          return false;
        }
      }
      if (maxRent > 0 && item.fees.baseRent > maxRent) {
        return false;
      }
      // 3. Search by User/Agent or Listing
      if (q) {
        const agentName = (item.agent?.fullName || '').toLowerCase();
        const agencyName = (item.agent?.agencyName || '').toLowerCase();
        const agentEmail = (item.agent?.email || '').toLowerCase();
        const matchesSearch =
          item.title.toLowerCase().includes(q) ||
          item.propertyType.toLowerCase().includes(q) ||
          item.city.toLowerCase().includes(q) ||
          item.neighborhood.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          agentName.includes(q) ||
          agencyName.includes(q) ||
          agentEmail.includes(q) ||
          (item.tags || []).some((t) => t.toLowerCase().includes(q)) ||
          (item.addons || []).some((a) => a.toLowerCase().includes(q));
        if (!matchesSearch) {
          return false;
        }
      }
      return true;
    });

    // 3. Freshness Ranking: verified fresh (< 48h) listings rank above those nearing the 72h check
    return list.sort((a, b) => {
      const aInfo = getListingLifecycleInfo(a);
      const bInfo = getListingLifecycleInfo(b);
      // Available properties rank above taken/grace ones
      if (aInfo.stage !== 'taken_grace' && bInfo.stage === 'taken_grace') return -1;
      if (aInfo.stage === 'taken_grace' && bInfo.stage !== 'taken_grace') return 1;
      // Fresh (<48h) ranks above needs_confirmation (48h-72h)
      if (aInfo.stage === 'fresh' && bInfo.stage === 'needs_confirmation') return -1;
      if (aInfo.stage === 'needs_confirmation' && bInfo.stage === 'fresh') return 1;
      return 0;
    });
  }, [listings, selectedCity, selectedState, selectedType, maxRent, searchQuery]);

  // Handler: Update listing availability status (Available, Under Inspection, Rented Out)
  const handleUpdateListingAvailability = (listingId: string, status: ListingAvailability) => {
    const now = new Date().toISOString();
    setListings((prev) =>
      prev.map((item) => {
        if (item.id !== listingId) return item;
        return {
          ...item,
          availabilityStatus: status,
          takenAt: status === 'Rented Out' ? now : undefined,
          lastConfirmedAt: status === 'Available' ? now : item.lastConfirmedAt,
          isArchived: false,
        };
      })
    );
    updateAvailability(listingId, status);
  };

  // Handler: Refresh 48-hour proof-of-life heartbeat (and relist 72h expired properties)
  const handleConfirmListingFreshness = (listingId: string) => {
    const now = new Date().toISOString();
    const existingItem = listings.find((item) => item.id === listingId);
    const refreshedSnapshot: PropertyListing | undefined = existingItem
      ? {
          ...existingItem,
          lastConfirmedAt: now,
          createdAt: now,
          availabilityStatus: 'Available',
          takenAt: undefined,
          isArchived: false,
        }
      : undefined;

    setListings((prev) =>
      prev.map((item) =>
        item.id === listingId
          ? {
              ...item,
              lastConfirmedAt: now,
              createdAt: now,
              availabilityStatus: 'Available',
              takenAt: undefined,
              isArchived: false,
            }
          : item
      )
    );
    confirmFreshness(listingId, refreshedSnapshot);
  };

  // Handler: Book an inspection slot
  const handleBookSlot = (newBooking: BookingRecord) => {
    const targetListing = listings.find((p) => p.id === newBooking.propertyId);

    recordMyDeviceBookingId(newBooking.id);
    setMyDeviceBookingIds((prev) => new Set([...prev, newBooking.id]));
    setBookings((prev) => [newBooking, ...prev.filter((b) => b.id !== newBooking.id)]);
    saveNewBooking(newBooking, targetListing);

    // Broadcast across all connected devices and open tabs immediately
    broadcastRealtimeEvent('NEW_BOOKING_REQUEST', {
      booking: newBooking,
      listing: targetListing,
    });

    // Record persistent inbox alerts for both the Agent and the Tenant
    if (targetListing) {
      recordNotificationInInbox({
        eventKey: `agent_booking_inbox_${newBooking.id}`,
        title: 'New Inspection Request',
        body: `${newBooking.applicantName} booked an inspection for "${targetListing.title}" (${newBooking.slotDate} • ${newBooking.slotTimeWindow}).`,
        type: 'inspection_request',
        recipientId: targetListing.agent?.id,
        recipientEmail: targetListing.agent?.email,
        recipientPhone: targetListing.agent?.phone,
        propertyId: targetListing.id,
        bookingId: newBooking.id,
        actionLabel: 'Review in Agent Portal',
      });
    }

    recordNotificationInInbox({
      eventKey: `tenant_booking_sent_${newBooking.id}`,
      title: 'Inspection Request Sent',
      body: `Your inspection request for "${targetListing?.title || 'the property'}" (${newBooking.slotDate} • ${newBooking.slotTimeWindow}) was sent to ${targetListing?.agent?.fullName || 'the agent'}.`,
      type: 'general',
      recipientId: currentUser?.id,
      recipientEmail: newBooking.applicantEmail || currentUser?.email,
      recipientPhone: newBooking.applicantPhone || currentUser?.phone,
      propertyId: newBooking.propertyId,
      bookingId: newBooking.id,
      actionLabel: 'View Inspection Pass',
    });

    setPushNotification({
      eventKey: `tenant_booking_toast_${newBooking.id}`,
      title: 'Inspection Request Sent!',
      body: `We notified ${targetListing?.agent?.fullName || 'the property agent'} of your request for "${targetListing?.title || 'the property'}". You'll be alerted as soon as they confirm.`,
      type: 'general',
      listing: targetListing,
      booking: newBooking,
      actionText: 'View Pass Status',
      onAction: () => {
        setIsMyPassesOpen(true);
      },
    });
    playNotificationSound('info');

    // Dispatch instant off-app Email Notifications to Agent and Tenant (non-blocking)
    sendInspectionRequestToAgentEmail(newBooking, targetListing).catch(() => {});
    sendInspectionSubmittedToTenantEmail(newBooking, targetListing).catch(() => {});

    // Proactively request device notification permission if not yet decided
    requestDeviceNotificationPermission().catch(() => {});

    // Update listing slot counter
    setListings((prevListings) =>
      prevListings.map((prop) => {
        if (prop.id !== newBooking.propertyId) return prop;

        return {
          ...prop,
          inspectionSlots: prop.inspectionSlots.map((slot) => {
            if (slot.id !== newBooking.slotId) return slot;

            if (newBooking.status === 'QUEUED') {
              return {
                ...slot,
                waitlistCount: slot.waitlistCount + 1,
              };
            } else {
              return {
                ...slot,
                bookedCount: Math.min(slot.capacityLimit, slot.bookedCount + 1),
              };
            }
          }),
        };
      })
    );
  };

  // Handler: Update existing booking
  const handleUpdateBooking = (updatedBooking: BookingRecord) => {
    setBookings((prev) =>
      prev.map((b) => (b.id === updatedBooking.id ? updatedBooking : b))
    );
  };

  // Handler: Cancel user booking
  const handleCancelBooking = (bookingId: string) => {
    setBookings((prev) => prev.filter((b) => b.id !== bookingId));
  };

  // Handler: Toggle saved/bookmarked property
  const handleToggleSaveProperty = (propId: string) => {
    const isAdding = !savedPropertyIds.includes(propId);
    if (isAdding) {
      const target = listings.find((l) => l.id === propId);
      if (target) recordListingEngagement(target);
    }
    setSavedPropertyIds((prev) =>
      prev.includes(propId) ? prev.filter((id) => id !== propId) : [...prev, propId]
    );
  };

  // Handler: Agent accepts a booking (Free instant contact unlock & push notification)
  const handleAcceptBooking = (bookingId: string) => {
    const targetBooking = bookings.find((b) => b.id === bookingId);
    if (!targetBooking) return;

    const targetListing = listings.find((p) => p.id === targetBooking.propertyId);
    if (!targetListing) return;

    // Concurrency Rule: Agent can accept an applicant ONLY if requested slot has active capacity (< 5 bookings)
    const targetSlot = targetListing.inspectionSlots.find((s) => s.id === targetBooking.slotId);
    if (targetSlot && targetSlot.bookedCount >= 5 && targetBooking.status === 'QUEUED') {
      setPlatformAlertModal({
        isOpen: true,
        title: 'Inspection Slot Full (Capacity Limit)',
        message: 'Concurrency limit reached: This inspection slot already has 5 confirmed applicants. An applicant must cancel before a standby applicant can be admitted.',
        badge: 'SLOT CAPACITY LIMIT',
        variant: 'warning',
        confirmText: 'Understood',
      });
      return;
    }

    const updatedBooking: BookingRecord = {
      ...targetBooking,
      status: 'CONFIRMED_UNLOCKED',
      confirmedAt: new Date().toISOString(),
    };

    setBookings((prev) =>
      prev.map((b) => (b.id === bookingId ? updatedBooking : b))
    );
    updateBookingStatus(bookingId, 'CONFIRMED_UNLOCKED');

    // Broadcast booking acceptance to user devices and tabs in real-time
    broadcastRealtimeEvent('BOOKING_ACCEPTED', {
      booking: updatedBooking,
      listing: targetListing,
    });

    // Dispatch instant off-app Email Notification with unlocked contact & address to Tenant
    sendInspectionResponseToTenantEmail(updatedBooking, targetListing, 'approved').catch(() => {});

    // Provide immediate feedback to the AGENT that they successfully confirmed the applicant
    if (currentUser.isAgent) {
      setPushNotification({
        title: '✅ Inspection Approved!',
        body: `You approved ${targetBooking.applicantName}'s inspection for "${targetListing.title}". Contact details unlocked for applicant.`,
        type: 'general',
      });
      playNotificationSound('info');
    }
  };

  // Handler: Agent declines a slot -> Notifies tenant with popup/sound and promotes next queued applicant if any!
  const handleRejectBooking = (bookingId: string) => {
    const targetBooking = bookings.find((b) => b.id === bookingId);
    if (!targetBooking) return;
    const targetListing = listings.find((p) => p.id === targetBooking.propertyId);

    const updatedRejectedBooking: BookingRecord = {
      ...targetBooking,
      status: 'REJECTED_BY_AGENT',
    };

    updateBookingStatus(bookingId, 'REJECTED_BY_AGENT');

    broadcastRealtimeEvent('BOOKING_REJECTED', {
      bookingId,
      booking: updatedRejectedBooking,
      listing: targetListing,
      propertyId: targetBooking.propertyId,
    });

    // Dispatch instant off-app Email Notification to Tenant that the slot was declined
    sendInspectionResponseToTenantEmail(updatedRejectedBooking, targetListing, 'declined').catch(() => {});

    // Provide immediate feedback to the AGENT that they declined this applicant
    if (currentUser.isAgent) {
      setPushNotification({
        title: 'Inspection Request Declined',
        body: `You declined ${targetBooking.applicantName}'s inspection request for "${targetListing?.title || 'the property'}". Notification sent to tenant.`,
        type: 'general',
      });
      playNotificationSound('info');
    }

    // Check if there is someone in the queue for this same slot to promote
    const queuedApplicant = bookings.find(
      (b) => b.propertyId === targetBooking.propertyId && b.slotId === targetBooking.slotId && b.status === 'QUEUED' && b.id !== bookingId
    );

    let promotedBooking: BookingRecord | undefined;
    if (queuedApplicant) {
      promotedBooking = {
        ...queuedApplicant,
        status: 'CONFIRMED_UNLOCKED' as const,
        queuePosition: undefined,
        confirmedAt: new Date().toISOString(),
      };
      updateBookingStatus(queuedApplicant.id, 'CONFIRMED_UNLOCKED');
      broadcastRealtimeEvent('BOOKING_ACCEPTED', {
        booking: promotedBooking,
        listing: targetListing,
      });
      sendInspectionResponseToTenantEmail(promotedBooking, targetListing, 'approved').catch(() => {});
    }

    // Keep the rejected booking in bookings with status REJECTED_BY_AGENT so the tenant can see the updated status
    setBookings((prev) =>
      prev.map((b) => {
        if (b.id === bookingId) {
          return updatedRejectedBooking;
        }
        if (promotedBooking && b.id === promotedBooking.id) {
          return promotedBooking;
        }
        if (b.propertyId === targetBooking.propertyId && b.slotId === targetBooking.slotId && b.queuePosition && b.queuePosition > 1) {
          return {
            ...b,
            queuePosition: b.queuePosition - 1,
          };
        }
        return b;
      })
    );
  };

  // Handler: Permanently delete an inspection booking (Admin override)
  const handleDeleteBooking = async (bookingId: string) => {
    setBookings((prev) => prev.filter((b) => b.id !== bookingId));
    await deleteBooking(bookingId);
    broadcastRealtimeEvent('BOOKING_DELETED', { bookingId });
  };

  // Handler: Open Agent Portal directly for already-registered agents, or Become Agent / Agent Signup for non-agents
  const handleListPropertyOrBecomeAgent = () => {
    const isRegisteredAgent =
      isAuthenticated &&
      Boolean(
        currentUser.isAgent ||
          currentUser.isAdmin ||
          currentUser.isSuperAdmin ||
          resolveUserPersona(currentUser) === 'agent'
      );

    if (isRegisteredAgent) {
      setCurrentRole('agent');
      localStorage.setItem('setlla_active_role', 'agent');
      localStorage.setItem('deltarent_active_role', 'agent');
      return;
    }

    if (isAuthenticated) {
      setIsBecomeAgentOpen(true);
    } else {
      handleOpenAgentSignup();
    }
  };

  // Handler: Create listing from agent onboarding form
  const handleListingCreated = (newListing: PropertyListing) => {
    setListings((prev) => [newListing, ...prev]);
    saveNewListing(newListing);

    // Confirm and reinforce agent profile for current user upon publishing listing
    const isSuper = isElvisSuperAdmin(currentUser) || currentUser.isSuperAdmin || currentUser.isAdmin;
    const upgraded: UserProfile = {
      ...currentUser,
      isAgent: true,
      isVerifiedTenant: false,
      isAdmin: isSuper ? true : currentUser.isAdmin,
      isSuperAdmin: isSuper ? true : currentUser.isSuperAdmin,
      persona: isSuper ? 'admin' : (currentUser.persona === 'admin' ? 'admin' : 'agent'),
      agencyName: newListing.agent?.agencyName || currentUser.agencyName || currentUser.fullName,
      cacNumber: newListing.agent?.cacNumber || currentUser.cacNumber || 'VERIFIED-REG',
      agentType: 'agency',
      phone: newListing.agent?.phone || currentUser.phone,
      operatingCity: newListing.city || currentUser.city || 'Asaba',
      operatingState: newListing.state || currentUser.state || 'Delta State',
    };
    setCurrentUser(upgraded);
    if (!isSuper) {
      setCurrentRole('agent');
      localStorage.setItem('setlla_active_role', 'agent');
      localStorage.setItem('deltarent_active_role', 'agent');
    }
    localStorage.setItem('setlla_user', JSON.stringify(upgraded));
    localStorage.setItem('deltarent_user', JSON.stringify(upgraded));

    unrecordDeletedUser(upgraded);

    saveRegisteredUser(upgraded, { skipBroadcast: true });
    saveRegisteredUserAsync(upgraded, { skipBroadcast: true });

    // Broadcast user registered/updated so admin console captures agent immediately
    broadcastRealtimeEvent('USER_REGISTERED', {
      user: upgraded,
    });

    broadcastRealtimeEvent('LISTING_CREATED', {
      listing: newListing,
    });

    // Notify all registered Tenants and other Agents via email so they return to Setlla
    notifyRegisteredUsersOfNewPropertyListing(newListing).catch((err) => {
      console.warn('[App] Property listing email broadcast notice:', err);
    });

    // Send background Web Push (VAPID) to subscribed Tenants and other Agents in the same state
    sendBackgroundWebPush({
      targetPersonas: ['tenant', 'agent'],
      targetState: newListing.state,
      excludeUserId: currentUser.id,
      title: `🏡 New Property in ${newListing.city}!`,
      body: `"${newListing.title}" — tap to view on Setlla.`,
      url: '/',
      tag: `new-listing-${newListing.id}`,
      actions: [
        { action: 'open', title: 'View Property' },
        { action: 'dismiss', title: 'Close' },
      ],
      listingMeta: {
        city: newListing.city,
        neighborhood: newListing.neighborhood,
        propertyType: newListing.propertyType,
        title: newListing.title,
        baseRent: newListing.fees?.baseRent,
      },
    }).catch(() => {});

    // Notify the agent that their property listing has been successfully published
    const publishedTitle = 'Property Listing Published';
    const publishedBody = `"${newListing.title}" in ${newListing.city} is now live on the Setlla Explore feed.`;
    setPushNotification({
      title: publishedTitle,
      body: publishedBody,
      type: 'listing_published',
      listing: newListing,
      actionText: 'View on Explore Feed',
      onAction: () => {
        setCurrentRole('tenant');
        setUserView('feed');
      },
    });
    showDeviceNotification(publishedTitle, {
      body: publishedBody,
    });
  };

  // Handler: Update listing from agent editor
  const handleListingUpdated = (updatedListing: PropertyListing) => {
    setListings((prev) => prev.map((l) => (l.id === updatedListing.id ? updatedListing : l)));
    updateListing(updatedListing);
    broadcastRealtimeEvent('LISTING_UPDATED', {
      listing: updatedListing,
    });
  };

  // Handler: Delete listing permanently
  const handleDeleteListing = async (listingId: string) => {
    recordDeletedListingId(listingId);
    setListings((prev) => prev.filter((l) => l.id !== listingId));
    broadcastRealtimeEvent('LISTING_DELETED', {
      listingId,
    });
    await deleteListing(listingId);
  };

  // Handler: User upgrades to Agent
  const handleBecomeAgent = async (agentData: {
    agencyName: string;
    cacNumber: string;
    phone: string;
    cities: string[];
  }) => {
    const updatedAgentProfile: UserProfile = {
      ...currentUser,
      isAgent: true,
      isVerifiedTenant: false,
      agencyName: agentData.agencyName,
      cacNumber: agentData.cacNumber,
      phone: agentData.phone,
      whatsapp: agentData.phone,
      agentType: 'agency',
      operatingCity: agentData.cities[0] || currentUser.city || 'Asaba',
      operatingState: currentUser.state || 'Delta State',
      kycStatus: currentUser.kycStatus === 'verified' ? 'verified' : 'pending',
      lastProfileEditAt: new Date().toISOString(),
    };

    unrecordDeletedUser(updatedAgentProfile);

    // 1. Immediately persist to localStorage so mobile reloads / refreshes remain Agent
    localStorage.setItem('setlla_user', JSON.stringify(updatedAgentProfile));
    localStorage.setItem('deltarent_user', JSON.stringify(updatedAgentProfile));
    localStorage.setItem('setlla_active_role', 'agent');
    localStorage.setItem('deltarent_active_role', 'agent');
    localStorage.setItem('setlla_active_view', 'feed');
    localStorage.setItem('deltarent_active_view', 'feed');
    localStorage.setItem('setlla_auth', 'true');
    localStorage.setItem('deltarent_auth', 'true');

    // 2. Update React application state
    setCurrentUser(updatedAgentProfile);
    setCurrentRole('agent');
    setUserView('feed');
    window.location.hash = '#/agent';

    // 3. Save to registry and Supabase platform_users database
    saveRegisteredUser(updatedAgentProfile, { skipBroadcast: true });
    await saveRegisteredUserAsync(updatedAgentProfile, { skipBroadcast: true });

    // 4. Broadcast live cross-device event so admin console updates immediately
    broadcastRealtimeEvent('USER_UPDATED', {
      user: updatedAgentProfile,
    });
  };

  // Centralized booking opener with auth guard:
  // If user is a guest/unauthenticated, prompt signup and remember listing to resume!
  const handleOpenBooking = (listing: PropertyListing) => {
    recordListingEngagement(listing);
    if (!isAuthenticated) {
      setPendingBookingListing(listing);
      setSignupNotice({
        title: 'Sign Up Required to Book Inspection',
        message: `Create a free account to book your inspection slot for "${listing.title}". It takes less than 30 seconds!`,
      });
      setSignupInitialRole('seeker');
      setSignupInitialMode('signup');
      setIsSignupOpen(true);
      return;
    }
    setActiveModalListing(listing);
  };

  const handleOpenSignup = (notice?: { title: string; message: string }) => {
    if (isAuthenticated || isAdminAuthenticated || currentRole === 'admin') return;
    setSignupNotice(notice && notice.title ? notice : null);
    setSignupInitialRole('seeker');
    setSignupInitialMode('signup');
    setIsSignupOpen(true);
  };

  const handleOpenPostAd = () => {
    if (!isAuthenticated) {
      setSignupNotice({
        title: 'Sign Up Required to Post on Setlla',
        message: 'Create a free Setlla account to post your sponsored advert or property promotion.',
      });
      setSignupInitialRole('seeker');
      setSignupInitialMode('signup');
      setIsSignupOpen(true);
      return;
    }
    setIsPostAdOpen(true);
  };

  const handleOpenLogin = () => {
    if (isAuthenticated || isAdminAuthenticated || currentRole === 'admin') return;
    setSignupNotice(null);
    setSignupInitialRole('seeker');
    setSignupInitialMode('login');
    setIsSignupOpen(true);
  };

  const handleOpenAgentSignup = () => {
    if (isAuthenticated || isAdminAuthenticated || currentRole === 'admin') return;
    setSignupNotice(null);
    setSignupInitialRole('agent');
    setSignupInitialMode('signup');
    setIsSignupOpen(true);
  };

  const handleSkipSignup = () => {
    sessionStorage.setItem('setlla_guest_skipped', 'true');
    setIsSignupOpen(false);
    setSignupNotice(null);
    setPendingBookingListing(null);
    setUserView('feed');
  };

  const handleOpenAdsPortal = useCallback(() => {
    if (!isAuthenticated && !getActiveAdvertiser()) {
      setSignupNotice({
        title: 'Sign Up Required to Launch Ad Campaigns',
        message: 'Create a free Setlla account to access the Customer Ads Portal and publish campaigns.',
      });
      setSignupInitialRole('seeker');
      setSignupInitialMode('signup');
      setIsSignupOpen(true);
      return;
    }
    if (getActiveAdvertiser()) {
      setUserView('partner');
      window.location.hash = '#/partner';
    } else {
      setIsAdvertiserAuthOpen(true);
    }
  }, [isAuthenticated]);

  const handleAdminAuthSuccess = useCallback((admin: UserProfile) => {
    setIsAdminAuthenticated(true);
    setActiveAdminUser(admin);
    setCurrentUser(admin);
    setCurrentRole('admin');
    setAdminExpiredNotice(null);
    setAdminIdleWarning(false);
    updateAdminLastActivity();
  }, []);

  // Super Admin 60-Minute Inactivity Watchdog & Auto-Logout
  useEffect(() => {
    if (!isAdminAuthenticated) {
      setAdminIdleWarning(false);
      return;
    }

    // 1. Throttled Activity Tracking on user interactions
    let lastRecorded = Date.now();
    const handleAdminInteraction = () => {
      const now = Date.now();
      // Throttle updates to local storage once every 10 seconds
      if (now - lastRecorded >= 10000) {
        lastRecorded = now;
        updateAdminLastActivity();
      }
      setAdminIdleWarning(false);
    };

    const interactionEvents: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    interactionEvents.forEach((evt) => {
      window.addEventListener(evt, handleAdminInteraction, { passive: true });
    });

    // 2. Inactivity check function
    const checkAdminInactivity = () => {
      if (isAdminSessionExpired()) {
        logoutAdminSession();
        setIsAdminAuthenticated(false);
        setActiveAdminUser(null);
        setAdminIdleWarning(false);
        setAdminExpiredNotice('Your administrator session expired due to 1 hour of inactivity. Please log in to continue.');
        return;
      }

      if (currentRole === 'admin') {
        const lastActivity = getAdminLastActivity();
        if (lastActivity && Date.now() - lastActivity >= ADMIN_INACTIVITY_WARNING_MS) {
          setAdminIdleWarning(true);
        } else {
          setAdminIdleWarning(false);
        }
      } else {
        setAdminIdleWarning(false);
      }
    };

    // Run check immediately on mount or state change
    checkAdminInactivity();

    // 3. Periodic watchdog interval (every 15 seconds)
    const intervalId = setInterval(checkAdminInactivity, 15000);

    // 4. Cold resume & tab return listeners (when waking phone, switching back to browser tab)
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        checkAdminInactivity();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      interactionEvents.forEach((evt) => {
        window.removeEventListener(evt, handleAdminInteraction);
      });
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [isAdminAuthenticated, currentRole]);

  // Listen for Supabase email confirmation link clicks (e.g. #access_token=... or session callbacks)
  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    const authorizeSuperAdminFromEmail = async (_email?: string | null) => {
      const verified = await verifyAdminSessionWithSupabase();
      if (verified) {
        const currentHash = typeof window !== 'undefined' ? window.location.hash.toLowerCase() : '';
        const currentSearch = typeof window !== 'undefined' ? window.location.search.toLowerCase() : '';
        const currentPath = typeof window !== 'undefined' ? (window.location.pathname || '').toLowerCase() : '';
        const isPartnerTarget = 
          currentHash.includes('partner') || 
          currentHash.includes('advertise') || 
          currentSearch.includes('partner') || 
          currentSearch.includes('advertise') || 
          currentPath.includes('/partner') || 
          userView === 'partner';

        // Always preserve Elvis as supreme authority and prevent auto-switching
        const resolved = (activeAdminUser && isElvisSuperAdmin(activeAdminUser))
          ? activeAdminUser
          : (isElvisSuperAdmin(verified) ? verified : (getActiveAdminUser() || verified));

        // Zero-Trust Console Gate:
        // Do NOT auto-authenticate the Super Admin console merely on window focus or background session refresh.
        // Auto-auth is ONLY permitted if there is an active cryptographic admin session token, or if the user arrived
        // via an explicit email confirmation / magic link callback (containing access_token, token_hash, or code).
        const hasActiveAdminSession = isSuperAdminAuthenticated();
        const hasExplicitAuthToken = 
          currentHash.includes('access_token') || 
          currentSearch.includes('token_hash') || 
          currentHash.includes('token_hash') || 
          currentSearch.includes('code=');

        if (!hasActiveAdminSession && !hasExplicitAuthToken) {
          // Keep activeAdminUser cached for verified admin recognition, but require manual login on AdminAuthPortal
          setActiveAdminUser(resolved);
          return;
        }

        setIsAdminAuthenticated(true);
        setActiveAdminUser(resolved);
        setCurrentUser(resolved);

        if (isPartnerTarget) {
          setUserView('partner');
          return;
        }

        const isExplicitAdminTarget = currentHash.includes('admin') || currentHash.includes('access_token') || currentSearch.includes('admin') || currentPath.includes('/admin');
        if (isExplicitAdminTarget) {
          setCurrentRole('admin');
          window.location.hash = '#/admin';
        }
      }
    };

    const handleEmailSession = async (email?: string | null) => {
      if (!email) return;
      const clean = normalizeEmail(email);

      // Verify against central platform_users: if the account is suspended, immediately terminate the session.
      // Never auto-create duplicate "healed" rows before OTP verification completes.
      if (clean !== 'admin@setlla.com') {
        const client = getSupabaseClient();
        if (client) {
          try {
            const { data: dbRows } = await client
              .from('platform_users')
              .select('id, is_suspended')
              .ilike('email', clean)
              .limit(1);

            const dbUser = Array.isArray(dbRows) && dbRows.length > 0 ? dbRows[0] : null;

            if (dbUser?.is_suspended) {
              console.warn('[App] Suspended account detected for:', clean, '- Terminating session.');
              try {
                await supabase.auth.signOut();
                clearPendingEmailOTP();
                localStorage.removeItem('setlla_user');
                localStorage.removeItem('setlla_auth');
                localStorage.removeItem('deltarent_user');
                localStorage.removeItem('deltarent_auth');
              } catch (_) {}
              setCurrentUser(GUEST_USER);
              setIsAuthenticated(false);
              return;
            }
          } catch (_) {}
        }
      }

      // 1. Check if this email matches an active pending signup verification only when confirmed via magic link callback
      const pending = getPendingEmailOTP();
      const hasUrlCallbackToken =
        typeof window !== 'undefined' &&
        (window.location.hash.includes('access_token') ||
          window.location.hash.includes('token_hash') ||
          window.location.search.includes('token_hash') ||
          window.location.search.includes('code='));

      if (pending && normalizeEmail(pending.email) === clean && pending.pendingUser && hasUrlCallbackToken) {
        const dupCheck = await findUserByCredentialAsync(clean);
        if (!dupCheck) {
          console.log('[App] Auto-activating pending user from email link confirmation:', clean);
          const user = pending.pendingUser;
          user.isEmailVerified = true;
          saveRegisteredUser(user, { allowReRegistration: true });
          saveRegisteredUserAsync(user, { allowReRegistration: true });
          clearPendingEmailOTP();
          setCurrentUser(user);
          setIsAuthenticated(true);
          localStorage.setItem('setlla_auth', 'true');
          localStorage.setItem('setlla_user', JSON.stringify(user));
          setIsSignupOpen(false);
          setSignupNotice(null);
          if (user.isAgent) {
            setCurrentRole('agent');
            setUserView('dashboard');
            window.location.hash = '#/agent';
          }
          return;
        }
      }

      // 2. Check if an existing registered user matches this email in local or cloud database
      try {
        const existingUser = findUserByCredential(clean) || (await findUserByCredentialAsync(clean));
        if (existingUser) {
          unrecordDeletedUser(existingUser);
          const wasAlreadyVerified = Boolean(existingUser.isEmailVerified);
          existingUser.isEmailVerified = true;
          saveRegisteredUser(existingUser, {
            allowReRegistration: true,
            skipBroadcast: true,
            skipCloudSync: wasAlreadyVerified,
          });
          if (!wasAlreadyVerified) {
            saveRegisteredUserAsync(existingUser, { allowReRegistration: true, skipBroadcast: true });
          }
          setCurrentUser((prev) => (prev.id === existingUser.id && prev.isEmailVerified ? prev : existingUser));
          setIsAuthenticated(true);
          localStorage.setItem('setlla_auth', 'true');
          localStorage.setItem('setlla_user', JSON.stringify(existingUser));
          setIsSignupOpen(false);
          setSignupNotice(null);
          const currentH = typeof window !== 'undefined' ? window.location.hash.toLowerCase() : '';
          const hasExplicitRoute = 
            currentH.includes('explore') || 
            currentH.includes('agent') || 
            currentH.includes('dashboard') || 
            currentH.includes('partner') || 
            currentH.includes('jobs') || 
            currentH.includes('admin');

          if (!hasExplicitRoute && existingUser.isAgent) {
            setCurrentRole('agent');
            setUserView('dashboard');
            window.location.hash = '#/agent';
          }
          return;
        }
      } catch (err) {
        console.warn('[App] Error resolving existing user from email session:', err);
      }

      await authorizeSuperAdminFromEmail(email);
    };

    // 1. Check existing session on load (handles instant token parse from email link redirect)
    supabase.auth.getSession().then(({ data: { session } }) => {
      const hash = typeof window !== 'undefined' ? window.location.hash : '';
      const search = typeof window !== 'undefined' ? window.location.search : '';
      const isRecovery = hash.includes('type=recovery') || search.includes('type=recovery');
      if (isRecovery) {
        setSignupInitialRole('seeker');
        setSignupInitialMode('reset_password');
        setIsSignupOpen(true);
        return;
      }
      if (session?.user?.email) {
        handleEmailSession(session.user.email);
      }
    }).catch(() => {});

    // 2. Subscribe to auth state changes (handles magic link click while app is open or loading)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        console.log('[App] Detected PASSWORD_RECOVERY event for:', session?.user?.email);
        setSignupInitialRole('seeker');
        setSignupInitialMode('reset_password');
        setIsSignupOpen(true);
        return;
      }
      if ((event === 'SIGNED_IN' || event === 'USER_UPDATED') && session?.user?.email) {
        handleEmailSession(session.user.email);
      }
    });

    // 3. Fallback: Parse URL parameters or hash for email confirmation / magic link / recovery redirects
    if (typeof window !== 'undefined') {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#\/?/, ''));

        const tokenHash = searchParams.get('token_hash') || hashParams.get('token_hash');
        const authType = (searchParams.get('type') || hashParams.get('type') || 'signup') as any;
        const code = searchParams.get('code') || hashParams.get('code');
        const accessToken = hashParams.get('access_token') || searchParams.get('access_token');

        if (authType === 'recovery') {
          if (tokenHash) {
            supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' }).then(({ data, error }) => {
              if (!error && (data?.user?.email || data?.session?.user?.email)) {
                setSignupInitialRole('seeker');
                setSignupInitialMode('reset_password');
                setIsSignupOpen(true);
                window.history.replaceState({}, document.title, window.location.pathname);
              }
            }).catch(() => {});
          } else {
            setSignupInitialRole('seeker');
            setSignupInitialMode('reset_password');
            setIsSignupOpen(true);
          }
          return;
        }

        if (tokenHash) {
          supabase.auth.verifyOtp({ token_hash: tokenHash, type: authType }).then(({ data, error }) => {
            if (!error && data?.user?.email) {
              handleEmailSession(data.user.email);
              window.history.replaceState({}, document.title, window.location.pathname);
            }
          }).catch(() => {});
        } else if (code) {
          supabase.auth.exchangeCodeForSession(code).then(({ data, error }) => {
            if (!error && data?.user?.email) {
              handleEmailSession(data.user.email);
              window.history.replaceState({}, document.title, window.location.pathname);
            }
          }).catch(() => {});
        } else if (accessToken) {
          supabase.auth.getUser(accessToken).then(({ data: { user } }) => {
            if (user?.email) {
              handleEmailSession(user.email);
            }
          }).catch(() => {});
        }
      } catch (_) {}
    }

    return () => {
      subscription.unsubscribe();
    };
  }, [handleAdminAuthSuccess]);

  const handleAdminSignOut = () => {
    logoutAdminSession();
    setIsAdminAuthenticated(false);
    setActiveAdminUser(null);
    if (isSupabaseConfigured()) {
      try {
        supabase.auth.signOut().catch(() => {});
      } catch (_) {}
    }
    setCurrentUser(GUEST_USER);
    setCurrentRole('tenant');
    setUserView('feed');
    if (typeof window !== 'undefined') {
      window.location.hash = '#/explore';
    }
  };

  const handleSignOut = () => {
    logoutAdminSession();
    setIsAdminAuthenticated(false);
    setActiveAdminUser(null);
    setIsAuthenticated(false);
    localStorage.removeItem('setlla_auth');
    localStorage.removeItem('deltarent_auth');
    localStorage.removeItem('setlla_user');
    localStorage.removeItem('deltarent_user');
    localStorage.removeItem('setlla_active_role');
    localStorage.removeItem('deltarent_active_role');
    localStorage.removeItem('setlla_active_view');
    localStorage.removeItem('deltarent_active_view');
    localStorage.removeItem('setlla_listings');
    localStorage.removeItem('deltarent_listings');
    localStorage.removeItem('setlla_job_listings');
    localStorage.removeItem('deltarent_job_listings');
    clearMyDeviceBookingIds();
    setMyDeviceBookingIds(new Set());
    setCurrentUser(GUEST_USER);
    setCurrentRole('tenant');
    setSavedPropertyIds([]);
    setUserView('feed');
    window.location.hash = '#/explore';
    fetchAllListings().then((fresh) => setListings(fresh)).catch(() => {});
  };

  const handleUpdateAvatar = (avatarUrl: string) => {
    const updated: UserProfile = {
      ...currentUser,
      avatarUrl,
    };
    saveRegisteredUser(updated);
    setCurrentUser(updated);
    localStorage.setItem('setlla_user', JSON.stringify(updated));
  };

  // Handler: Update current user from signup/login modal
  const handleUpdateUser = (updatedUser: UserProfile, role?: UserRole, targetRoom?: 'rentals' | 'jobs') => {
    unrecordDeletedUser(updatedUser);
    saveRegisteredUser(updatedUser, { allowReRegistration: true });
    saveRegisteredUserAsync(updatedUser, { allowReRegistration: true });
    broadcastRealtimeEvent('USER_REGISTERED', { user: updatedUser });
    setCurrentUser(updatedUser);
    setIsAuthenticated(true);
    setIsSignupOpen(false);
    localStorage.setItem('setlla_auth', 'true');
    localStorage.setItem('setlla_user', JSON.stringify(updatedUser));
    setSignupNotice(null);

    if (updatedUser.savedListingIds) {
      setSavedPropertyIds(updatedUser.savedListingIds);
    }

    const resolvedRoom = targetRoom || (
      (updatedUser.persona === 'job_seeker' || updatedUser.persona === 'employer') ? 'jobs' : 'rentals'
    );
    handleRoomChange(resolvedRoom);

    if ((role === 'admin' || updatedUser.isAdmin || updatedUser.isSuperAdmin) && isSuperAdminAuthenticated()) {
      setCurrentRole('admin');
      setPendingBookingListing(null);
    } else if (role === 'agent' || updatedUser.isAgent) {
      setCurrentRole('agent');
      setPendingBookingListing(null);
    } else {
      setCurrentRole('tenant');
      // If there was a pending booking attempt, smoothly open the inspection booking modal for them!
      if (pendingBookingListing) {
        const target = pendingBookingListing;
        setPendingBookingListing(null);
        setTimeout(() => {
          setActiveModalListing(target);
        }, 350);
      }
    }
  };

  // Reset filters
  const handleResetFilters = () => {
    setSelectedState('All States');
    setSelectedCity('All Delta Cities');
    setSelectedType('All Property Types');
    setMaxRent(0);
    setSearchQuery('');
  };

  // Determine root container layout:
  // Feed view is viewport-locked for continuous momentum feeds (both Rentals and Setlla Jobs) so desktop ad sidebars stay static while feeds scroll
  const isFeedView = (activeRoom === 'rentals' || activeRoom === 'jobs') && (currentRole === 'tenant' || currentRole === 'seeker') && userView === 'feed';

  return (
    <div className={`bg-[#FCF9F5] text-[#000004] flex flex-col font-body selection:bg-[#342A21]/15 selection:text-[#342A21] ${
      isFeedView ? 'h-screen h-[100dvh] overflow-hidden' : 'min-h-screen overflow-x-hidden'
    }`}>
      {/* 1. Global Navigation Header (Strictly rendered for public pages, never for admin portal) */}
      {currentRole !== 'admin' && userView !== 'partner' && (
        <Header
          currentRole={currentRole}
          onChangeRole={setCurrentRole}
          userView={userView}
          onChangeUserView={setUserView}
          activeBookings={userBookings}
          activeRoom={activeRoom}
          onChangeRoom={handleRoomChange}
          onOpenMyPasses={() => {
            if (!isAuthenticated) {
              handleOpenSignup();
              return;
            }
            setIsMyPassesOpen(true);
          }}
          onOpenNotifications={() => {
            if (!isAuthenticated) {
              handleOpenSignup();
              return;
            }
            setIsMyPassesOpen(true);
          }}
          onOpenProfile={() => {
            if (!isAuthenticated) {
              handleOpenSignup();
              return;
            }
            setIsProfileOpen(true);
          }}
          currentUser={currentUser}
          onOpenBecomeAgent={handleListPropertyOrBecomeAgent}
          onOpenSignup={handleOpenSignup}
          onOpenLogin={handleOpenLogin}
          isAuthenticated={isAuthenticated}
          onOpenAgentSignup={handleOpenAgentSignup}
        />
      )}

      {/* Platform Emergency Announcement Banner */}
      {currentRole !== 'admin' && userView !== 'partner' && platformSettings.emergencyAnnouncementActive && platformSettings.emergencyAnnouncement && (
        <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-amber-600 text-white px-4 py-2.5 text-xs font-bold text-center shadow-xs flex items-center justify-center gap-2 border-b border-amber-800 z-40">
          <span className="w-2 h-2 rounded-full bg-amber-300 shrink-0" />
          <span>{platformSettings.emergencyAnnouncement}</span>
        </div>
      )}

      {/* 2. Main Content Area */}
      {userView === 'partner' ? (
        /* Setlla Partner & Brand Advertising Dedicated Standalone Page */
        <main className="flex-1 w-full min-h-screen">
          <Suspense fallback={<SectionLoadingFallback label="Loading Partner Portal..." />}>
            <PartnerPortalPage
              currentUser={currentUser}
              onBackToExplore={() => {
                // Strictly ensure any admin state is purged so Explore Feed NEVER opens with admin privileges
                setIsAdminAuthenticated(false);
                try {
                  localStorage.removeItem('setlla_admin_auth');
                  localStorage.removeItem('setlla_admin_user');
                } catch (_) {}
                setCurrentRole('tenant');
                setUserView('feed');
                window.location.hash = activeRoom === 'jobs' ? '#/jobs' : '#/explore';
              }}
              onAdSubmitted={handleAddAdvert}
            />
          </Suspense>
        </main>
      ) : userView === 'dashboard' && isAuthenticated ? (
        activeRoom === 'jobs' ? (
          (currentRole === 'agent' || currentUser.isAgent || currentUser.persona === 'employer') ? (
            /* Setlla Job Agent & Employer Dashboard */
            <main className="flex-1 w-full pt-16">
              <JobAgentDashboard
                currentUser={currentUser}
                onSwitchToFeed={() => {
                  setCurrentRole('tenant');
                  setUserView('feed');
                }}
                onSwitchToRentals={() => handleRoomChange('rentals')}
                isAuthenticated={isAuthenticated}
              />
            </main>
          ) : (
            /* Setlla Jobs Candidate Dashboard */
            <main className="flex-1 w-full pt-16">
              <JobsDashboard
                currentUser={currentUser}
                onSwitchToFeed={() => setUserView('feed')}
                onOpenSignup={handleOpenSignup}
                onOpenPostAd={handleOpenPostAd}
                isAuthenticated={isAuthenticated}
              />
            </main>
          )
        ) : currentUser.isAgent ? (
          /* If the user is an agent, their dashboard is the Agent Dashboard */
          <main className="flex-1 w-full">
            <AgentDashboard
              currentUser={currentUser}
              listings={listings}
              bookings={bookings}
              onAcceptBooking={handleAcceptBooking}
              onRejectBooking={handleRejectBooking}
              onListingCreated={handleListingCreated}
              onListingUpdated={handleListingUpdated}
              onDeleteListing={handleDeleteListing}
              onUpdateAvailability={handleUpdateListingAvailability}
              onConfirmFreshness={handleConfirmListingFreshness}
              hasMoreServerListings={hasMoreServerListings}
              onLoadMoreListings={handleLoadMoreListings}
              onSwitchToSeeker={() => {
                setCurrentRole('tenant');
                setUserView('feed');
              }}
              onSwitchToTenant={() => {
                setCurrentRole('tenant');
                setUserView('feed');
              }}
              onOpenAdsPortal={handleOpenAdsPortal}
            />
          </main>
        ) : (
          /* Tenant / User Dashboard: Strictly for authenticated non-agent tenants */
          <main className="flex-1 w-full">
            <UserDashboard
              currentUser={currentUser}
              listings={listings}
              bookings={userBookings}
              savedPropertyIds={savedPropertyIds}
              onToggleSaveProperty={handleToggleSaveProperty}
              onOpenBookingModal={handleOpenBooking}
              onCancelBooking={handleCancelBooking}
              onOpenMyPasses={() => setIsMyPassesOpen(true)}
              onOpenBecomeAgent={handleListPropertyOrBecomeAgent}
              onOpenSignup={handleOpenSignup}
              onSwitchToFeed={() => setUserView('feed')}
              onSwitchToAgent={() => setCurrentRole('agent')}
              isAuthenticated={isAuthenticated}
              onOpenAdsPortal={handleOpenAdsPortal}
            />
          </main>
        )
      ) : activeRoom === 'jobs' ? (
        (currentRole === 'agent' || (currentUser.isAgent && userView !== 'feed')) ? (
          /* Setlla Job Agent & Employer Portal */
          <main className="flex-1 w-full pt-16">
            <JobAgentDashboard
              currentUser={currentUser}
              onSwitchToFeed={() => {
                setCurrentRole('tenant');
                setUserView('feed');
              }}
              onSwitchToRentals={() => handleRoomChange('rentals')}
              isAuthenticated={isAuthenticated}
            />
          </main>
        ) : (
          /* Setlla Jobs Continuous Feed */
          <main className="flex-1 w-full h-[calc(100dvh-4rem)] mt-16 flex flex-col overflow-hidden bg-[#FCF9F5]">
            <JobsFeed
              currentUser={currentUser}
              adverts={activePublicAdverts}
              onSelectAdvert={handleSelectAdvert}
              onTriggerSignup={handleOpenSignup}
              isAuthenticated={isAuthenticated}
              onOpenPostAd={handleOpenPostAd}
              onOpenEmployerPortal={() => {
                if (!isAuthenticated) {
                  setSignupNotice({
                    title: 'Sign Up Required to Post a Vacancy',
                    message: 'Create a free Employer or Agent account on Setlla to publish job vacancies.',
                  });
                  setSignupInitialRole('agent');
                  setSignupInitialMode('signup');
                  setIsSignupOpen(true);
                  return;
                }
                setCurrentRole('agent');
                setUserView('dashboard');
              }}
            />
          </main>
        )
      ) : (currentRole === 'tenant' || currentRole === 'seeker' || userView === 'feed') && currentRole !== 'agent' ? (
          /* Tenant Snap Feed View */
          <main className="flex-1 w-full h-[calc(100dvh-4rem)] flex flex-col items-center justify-center relative overflow-hidden">
            {/* Snap-Feed Filter Bar with Squared Rounded-Edges Adverts Tray */}
            <FilterBar
              selectedCity={selectedCity}
              onSelectCity={setSelectedCity}
              selectedType={selectedType}
              onSelectType={setSelectedType}
              selectedState={selectedState}
              onSelectState={setSelectedState}
              maxRent={maxRent}
              onSelectMaxRent={setMaxRent}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              totalFiltered={filteredListings.length}
              listings={listings}
              adverts={activePublicAdverts}
              onSelectAdvert={handleSelectAdvert}
              onOpenPostAd={handleOpenPostAd}
            />

            {/* Responsive Layout: Desktop features Sponsored Ads on left; mobile features in-feed sponsored carousel as tenants scroll down */}
            <div className="w-full max-w-7xl mx-auto h-[calc(100dvh-112px)] mt-[112px] flex items-center justify-center gap-6 px-2 sm:px-6 overflow-hidden">
              {/* Desktop Left Side Sponsored Ads */}
              <DesktopAdvertSidebar
                adverts={activePublicAdverts}
                onSelectAdvert={handleSelectAdvert}
                onOpenPostAd={handleOpenPostAd}
              />

              {/* Main Property Rental Continuous Feed */}
              <div className="w-full max-w-xl xl:max-w-2xl h-full overflow-hidden flex-1 flex flex-col justify-start">
                <PropertyFeed
                  listings={filteredListings}
                  bookings={bookings}
                  userBookings={userBookings}
                  onBookSlot={handleBookSlot}
                  onUpdateBooking={handleUpdateBooking}
                  onSimulateAgentAccept={handleAcceptBooking}
                  onOpenBookingModal={handleOpenBooking}
                  onUpdateAvailability={handleUpdateListingAvailability}
                  onConfirmFreshness={handleConfirmListingFreshness}
                  onResetFilters={handleResetFilters}
                  adverts={activePublicAdverts}
                  onSelectAdvert={handleSelectAdvert}
                  onOpenPostAd={handleOpenPostAd}
                  totalListingsCount={listings.length}
                  isAuthenticated={isAuthenticated}
                  onTriggerSignup={handleOpenSignup}
                  hasMoreServerListings={hasMoreServerListings}
                  onLoadMoreListings={handleLoadMoreListings}
                  onOpenBecomeAgent={handleListPropertyOrBecomeAgent}
                />
              </div>
            </div>
          </main>
      ) : (
        /* Agent Mode Portal */
        <main className="flex-1 w-full">
          <AgentDashboard
            currentUser={currentUser}
            listings={listings}
            bookings={bookings}
            onAcceptBooking={handleAcceptBooking}
            onRejectBooking={handleRejectBooking}
            onListingCreated={handleListingCreated}
            onListingUpdated={handleListingUpdated}
            onDeleteListing={handleDeleteListing}
            onUpdateAvailability={handleUpdateListingAvailability}
            onConfirmFreshness={handleConfirmListingFreshness}
            onSwitchToSeeker={() => {
              setCurrentRole('tenant');
              setUserView('feed');
            }}
            onSwitchToTenant={() => {
              setCurrentRole('tenant');
              setUserView('feed');
            }}
            onOpenAdsPortal={handleOpenAdsPortal}
          />
        </main>
      )}

      {/* 3. Global Drawers & Modals */}
      <NotificationsModal
        isOpen={isMyPassesOpen}
        onClose={() => setIsMyPassesOpen(false)}
        bookings={userBookings}
        allBookings={bookings}
        listings={listings}
        currentUser={currentUser}
        onOpenBookingModal={handleOpenBooking}
        onAcceptBooking={handleAcceptBooking}
        onRejectBooking={handleRejectBooking}
        onConfirmListingFreshness={handleConfirmListingFreshness}
        onUpdateAvailability={handleUpdateListingAvailability}
      />

      <UserProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        currentRole={currentRole}
        onChangeRole={setCurrentRole}
        activeBookings={userBookings}
        onOpenMyPasses={() => setIsMyPassesOpen(true)}
        currentUser={currentUser}
        onUpdateAvatar={handleUpdateAvatar}
        onUpdateProfile={handleUpdateUser}
        onOpenBecomeAgent={handleListPropertyOrBecomeAgent}
        onOpenSignup={handleOpenSignup}
        onSignOut={handleSignOut}
        onOpenAdsPortal={handleOpenAdsPortal}
      />

      {/* Customer Ads Authentication & OTP Verification Modal */}
      <AdvertiserAuthModal
        isOpen={isAdvertiserAuthOpen}
        onClose={() => setIsAdvertiserAuthOpen(false)}
        initialMode="signup"
        initialEmail={currentUser?.email || ''}
        initialName={currentUser?.fullName || ''}
        initialPhone={currentUser?.phone || ''}
        initialCompanyName={currentUser?.agencyName || currentUser?.fullName || ''}
        onAuthSuccess={(_advertiser) => {
          setIsAdvertiserAuthOpen(false);
          setUserView('partner');
          window.location.hash = '#/partner';
        }}
      />

      <BecomeAgentModal
        isOpen={isBecomeAgentOpen}
        onClose={() => setIsBecomeAgentOpen(false)}
        currentUser={currentUser}
        onBecomeAgent={handleBecomeAgent}
      />

      {/* Sign In / Sign Up Modal: Strictly for non-admin visitor views */}
      {currentRole !== 'admin' && (
        <SignupModal
          isOpen={isSignupOpen}
          onClose={() => {
            setIsSignupOpen(false);
            setSignupNotice(null);
          }}
          currentUser={currentUser}
          onUpdateUser={handleUpdateUser}
          onSkip={handleSkipSignup}
          initialRole={signupInitialRole}
          initialMode={signupInitialMode}
          notice={signupNotice}
          isAuthenticated={isAuthenticated}
        />
      )}

      {activeModalListing && (
        <InspectionBookingModal
          isOpen={true}
          onClose={() => setActiveModalListing(null)}
          listing={activeModalListing}
          existingBooking={userBookings.find((b) => b.propertyId === activeModalListing.id)}
          currentUser={currentUser}
          onBookSlot={handleBookSlot}
          onUpdateBooking={handleUpdateBooking}
          onSimulateAgentAccept={handleAcceptBooking}
        />
      )}


      <PostAdModal
        isOpen={isPostAdOpen}
        onClose={() => setIsPostAdOpen(false)}
        onAddAdvert={handleAddAdvert}
      />

      <PartnerAdSubmissionModal
        isOpen={isPartnerPortalOpen}
        onClose={() => setIsPartnerPortalOpen(false)}
        onSubmissionSuccess={handleAddAdvert}
        onOpenFullPage={() => {
          setIsPartnerPortalOpen(false);
          setUserView('partner');
        }}
      />

      {/* 4. Instant PWA Web Push Notification Banner Simulation */}
      <PushNotificationBanner
        notification={pushNotification}
        queuedCount={notificationQueue.length}
        onDismiss={() => setPushNotification(null)}
        onClickNotification={(data) => {
          setPushNotification(null);
          if (data.onAction) {
            data.onAction();
          } else if (data.listing && data.booking) {
            setUnlockedSheetData({ listing: data.listing, booking: data.booking });
          }
        }}
      />

      {/* 5. Global Free Instant Unlocked Contact Sheet */}
      {unlockedSheetData && (
        <UnlockedContactSheet
          isOpen={Boolean(unlockedSheetData)}
          onClose={() => setUnlockedSheetData(null)}
          listing={unlockedSheetData.listing}
          booking={unlockedSheetData.booking}
        />
      )}

      {/* Global Platform Notice / Alert Modal */}
      {platformAlertModal && (
        <CustomConfirmModal
          isOpen={platformAlertModal.isOpen}
          title={platformAlertModal.title}
          message={platformAlertModal.message}
          badge={platformAlertModal.badge}
          variant={platformAlertModal.variant}
          confirmText={platformAlertModal.confirmText}
          isAlertOnly={true}
          onConfirm={() => setPlatformAlertModal(null)}
          onCancel={() => setPlatformAlertModal(null)}
        />
      )}

      {/* Global PWA Install & Add-to-Home-Screen Prompt (New Visitors on Explore & All Signed-up Users) */}
      <PWAInstallBanner currentUser={currentUser} />
    </div>
  );
}

export default App;
