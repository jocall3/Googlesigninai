import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import type { Feature } from '../../types.ts';

interface SystemStatus {
  time: Date;
  battery: {
    level: number;
    isCharging: boolean;
    remainingTime?: string;
  };
  network: {
    isConnected: boolean;
    type: 'wifi' | 'ethernet' | 'none';
    ssid?: string;
    speedMbps?: number;
    signalStrength?: number;
    ipAddress?: string;
  };
  volume: number;
  isMuted: boolean;
  isWifiEnabled: boolean;
  isBluetoothEnabled: boolean;
  brightness: number;
  focusModeActive: boolean;
  notifications: Notification[];
  isDNDActive: boolean;
  isDarkMode: boolean;
  screenOrientationLocked: boolean;
  powerSavingMode: boolean;
}

interface Notification {
  id: string;
  title: string;
  message: string;
  timestamp: Date;
  read: boolean;
  category: 'system' | 'app' | 'alert';
  priority: 'high' | 'medium' | 'low';
  icon?: React.ReactNode;
  action?: () => void;
  actions?: { label: string; handler: () => void }[];
}

interface QuickSettingToggle {
  id: string;
  icon: React.ReactNode;
  label: string;
  isActive: boolean;
  onToggle: () => void;
  tooltip: string;
  ariaLabel: string;
}

interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
}

const useSystemContext = () => {
  const [systemStatus, setSystemStatus] = useState<SystemStatus>(() => ({
    time: new Date(),
    battery: { level: 85, isCharging: true, remainingTime: '2h 30m' },
    network: { isConnected: true, type: 'wifi', ssid: 'Enterprise_WiFi', speedMbps: 300, signalStrength: 80, ipAddress: '192.168.1.100' },
    volume: 65,
    isMuted: false,
    isWifiEnabled: true,
    isBluetoothEnabled: true,
    brightness: 80,
    focusModeActive: false,
    notifications: [
      { id: 'notif1', title: 'System Update', message: 'Critical updates are available. Restart required.', timestamp: new Date(Date.now() - 120000), read: false, category: 'system', priority: 'high', icon: <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm.707-10.293a1 1 0 00-1.414-1.414L8 8.586V6a1 1 0 10-2 0v2.586L4.707 7.293a1 1 0 00-1.414 1.414l3 3a1 1 0 001.414 0l3-3z" clipRule="evenodd"></path></svg>,
        actions: [{ label: 'Restart now', handler: () => console.log('Restarting system...') }]
      },
      { id: 'notif2', title: 'New Email', message: 'You have 3 new emails from John Doe.', timestamp: new Date(Date.now() - 3600000), read: true, category: 'app', priority: 'medium', icon: <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z"></path><path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z"></path></svg>,
        actions: [{ label: 'View emails', handler: () => console.log('Opening email client...') }]
      },
      { id: 'notif3', title: 'Calendar Reminder', message: 'Meeting with Project Team in 15 minutes.', timestamp: new Date(Date.now() - 600000), read: false, category: 'alert', priority: 'high', icon: <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z" clipRule="evenodd"></path></svg>
      },
    ],
    isDNDActive: false,
    isDarkMode: true,
    screenOrientationLocked: false,
    powerSavingMode: false,
  }));

  const [currentLanguage, setCurrentLanguage] = useState<string>('en');
  const [availableLanguages] = useState<LanguageOption[]>([
    { code: 'en', name: 'English', nativeName: 'English' },
    { code: 'es', name: 'Spanish', nativeName: 'Español' },
    { code: 'fr', name: 'French', nativeName: 'Français' },
    { code: 'de', name: 'German', nativeName: 'Deutsch' },
    { code: 'it', name: 'Italian', nativeName: 'Italiano' },
    { code: 'pt', name: 'Portuguese', nativeName: 'Português' },
    { code: 'ja', name: 'Japanese', nativeName: '日本語' },
    { code: 'zh', name: 'Chinese', nativeName: '中文' },
    { code: 'ru', name: 'Russian', nativeName: 'Русский' },
    { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
  ]);

  const setBatteryLevel = useCallback((level: number) => setSystemStatus(prev => ({ ...prev, battery: { ...prev.battery, level } })), []);
  const setChargingStatus = useCallback((isCharging: boolean) => setSystemStatus(prev => ({ ...prev, battery: { ...prev.battery, isCharging } })), []);
  const setRemainingBatteryTime = useCallback((time: string) => setSystemStatus(prev => ({ ...prev, battery: { ...prev.battery, remainingTime: time } })), []);
  const setNetworkConnection = useCallback((isConnected: boolean) => setSystemStatus(prev => ({ ...prev, network: { ...prev.network, isConnected } })), []);
  const setNetworkType = useCallback((type: 'wifi' | 'ethernet' | 'none') => setSystemStatus(prev => ({ ...prev, network: { ...prev.network, type } })), []);
  const setNetworkSsid = useCallback((ssid: string) => setSystemStatus(prev => ({ ...prev, network: { ...prev.network, ssid } })), []);
  const setVolume = useCallback((volume: number) => setSystemStatus(prev => ({ ...prev, volume })), []);
  const toggleMute = useCallback(() => setSystemStatus(prev => ({ ...prev, isMuted: !prev.isMuted })), []);
  const toggleWifi = useCallback(() => setSystemStatus(prev => ({ ...prev, isWifiEnabled: !prev.isWifiEnabled })), []);
  const toggleBluetooth = useCallback(() => setSystemStatus(prev => ({ ...prev, isBluetoothEnabled: !prev.isBluetoothEnabled })), []);
  const setBrightness = useCallback((brightness: number) => setSystemStatus(prev => ({ ...prev, brightness })), []);
  const toggleFocusMode = useCallback(() => setSystemStatus(prev => ({ ...prev, focusModeActive: !prev.focusModeActive })), []);
  const toggleDND = useCallback(() => setSystemStatus(prev => ({ ...prev, isDNDActive: !prev.isDNDActive })), []);
  const toggleDarkMode = useCallback(() => setSystemStatus(prev => ({ ...prev, isDarkMode: !prev.isDarkMode })), []);
  const toggleScreenOrientationLock = useCallback(() => setSystemStatus(prev => ({ ...prev, screenOrientationLocked: !prev.screenOrientationLocked })), []);
  const togglePowerSavingMode = useCallback(() => setSystemStatus(prev => ({ ...prev, powerSavingMode: !prev.powerSavingMode })), []);

  const markNotificationAsRead = useCallback((id: string) => {
    setSystemStatus(prev => ({
      ...prev,
      notifications: prev.notifications.map(n => n.id === id ? { ...n, read: true } : n),
    }));
  }, []);
  const addNotification = useCallback((notification: Notification) => {
    setSystemStatus(prev => ({
      ...prev,
      notifications: [...prev.notifications, notification],
    }));
  }, []);
  const removeNotification = useCallback((id: string) => {
    setSystemStatus(prev => ({
      ...prev,
      notifications: prev.notifications.filter(n => n.id !== id),
    }));
  }, []);
  const clearAllNotifications = useCallback(() => {
    setSystemStatus(prev => ({
      ...prev,
      notifications: prev.notifications.map(n => ({ ...n, read: true })),
    }));
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setSystemStatus(prev => ({ ...prev, time: new Date() }));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const t = useCallback((key: string, args?: Record<string, string | number>) => {
    const translations: Record<string, Record<string, string>> = {
      en: {
        'system.start': 'Start',
        'system.search': 'Search...',
        'system.taskView': 'Task View',
        'system.restoreWindow': 'Restore {windowName}',
        'system.closeWindow': 'Close {windowName}',
        'system.maximizeWindow': 'Maximize {windowName}',
        'system.minimizeWindow': 'Minimize {windowName}',
        'system.pinWindow': 'Pin {windowName}',
        'system.unpinWindow': 'Unpin {windowName}',
        'system.volume': 'Volume',
        'system.mute': 'Mute',
        'system.unmute': 'Unmute',
        'system.network': 'Network',
        'system.connected': 'Connected',
        'system.disconnected': 'Disconnected',
        'system.wifi': 'Wi-Fi',
        'system.ethernet': 'Ethernet',
        'system.noNetwork': 'No network',
        'system.battery': 'Battery',
        'system.charging': 'Charging',
        'system.notCharging': 'Not charging',
        'system.quickSettings': 'Quick Settings',
        'system.notifications': 'Notifications',
        'system.noNewNotifications': 'No new notifications',
        'system.clearAll': 'Clear All',
        'setting.wifi': 'Wi-Fi',
        'setting.bluetooth': 'Bluetooth',
        'setting.brightness': 'Brightness',
        'setting.focusMode': 'Focus Mode',
        'setting.language': 'Language',
        'setting.doNotDisturb': 'Do Not Disturb',
        'setting.darkMode': 'Dark Mode',
        'setting.orientationLock': 'Orientation Lock',
        'setting.powerSaving': 'Power Saving',
        'time.format': '{hour}:{minute}:{second}',
        'date.formatLong': '{dayOfWeek}, {month} {day}, {year}',
        'date.formatShort': '{month}/{day}/{year}',
        'date.today': 'Today',
        'date.day.mon': 'Mon', 'date.day.tue': 'Tue', 'date.day.wed': 'Wed', 'date.day.thu': 'Thu', 'date.day.fri': 'Fri', 'date.day.sat': 'Sat', 'date.day.sun': 'Sun',
        'date.month.jan': 'January', 'date.month.feb': 'February', 'date.month.mar': 'March', 'date.month.apr': 'April', 'date.month.may': 'May', 'date.month.jun': 'June',
        'date.month.jul': 'July', 'date.month.aug': 'August', 'date.month.sep': 'September', 'date.month.oct': 'October', 'date.month.nov': 'November', 'date.month.dec': 'December',
        'calendar.previousMonth': 'Previous Month',
        'calendar.nextMonth': 'Next Month',
        'notification.markRead': 'Mark Read',
        'notification.viewEmails': 'View Emails',
        'notification.restartNow': 'Restart Now',
        'generic.apply': 'Apply',
        'generic.cancel': 'Cancel',
        'generic.save': 'Save',
        'generic.options': 'Options',
        'generic.settings': 'Settings',
        'menu.file': 'File',
        'menu.edit': 'Edit',
        'menu.view': 'View',
        'menu.help': 'Help',
        'dialog.confirm': 'Confirm',
        'dialog.warning': 'Warning',
        'dialog.error': 'Error',
        'dialog.success': 'Success',
      },
      es: {
        'system.start': 'Inicio',
        'system.search': 'Buscar...',
        'system.taskView': 'Vista de tareas',
        'system.restoreWindow': 'Restaurar {windowName}',
        'system.closeWindow': 'Cerrar {windowName}',
        'system.maximizeWindow': 'Maximizar {windowName}',
        'system.minimizeWindow': 'Minimizar {windowName}',
        'system.pinWindow': 'Anclar {windowName}',
        'system.unpinWindow': 'Desanclar {windowName}',
        'system.volume': 'Volumen',
        'system.mute': 'Silenciar',
        'system.unmute': 'Activar sonido',
        'system.network': 'Red',
        'system.connected': 'Conectado',
        'system.disconnected': 'Desconectado',
        'system.wifi': 'Wi-Fi',
        'system.ethernet': 'Ethernet',
        'system.noNetwork': 'Sin red',
        'system.battery': 'Batería',
        'system.charging': 'Cargando',
        'system.notCharging': 'No cargando',
        'system.quickSettings': 'Ajustes rápidos',
        'system.notifications': 'Notificaciones',
        'system.noNewNotifications': 'No hay notificaciones nuevas',
        'system.clearAll': 'Borrar todo',
        'setting.wifi': 'Wi-Fi',
        'setting.bluetooth': 'Bluetooth',
        'setting.brightness': 'Brillo',
        'setting.focusMode': 'Modo de concentración',
        'setting.language': 'Idioma',
        'setting.doNotDisturb': 'No molestar',
        'setting.darkMode': 'Modo oscuro',
        'setting.orientationLock': 'Bloqueo de orientación',
        'setting.powerSaving': 'Ahorro de energía',
        'time.format': '{hour}:{minute}:{second}',
        'date.formatLong': '{dayOfWeek}, {day} de {month}, {year}',
        'date.formatShort': '{day}/{month}/{year}',
        'date.today': 'Hoy',
        'date.day.mon': 'Lun', 'date.day.tue': 'Mar', 'date.day.wed': 'Mié', 'date.day.thu': 'Jue', 'date.day.fri': 'Vie', 'date.day.sat': 'Sáb', 'date.day.sun': 'Dom',
        'date.month.jan': 'Enero', 'date.month.feb': 'Febrero', 'date.month.mar': 'Marzo', 'date.month.apr': 'Abril', 'date.month.may': 'Mayo', 'date.month.jun': 'Junio',
        'date.month.jul': 'Julio', 'date.month.aug': 'Agosto', 'date.month.sep': 'Septiembre', 'date.month.oct': 'Octubre', 'date.month.nov': 'Noviembre', 'date.month.dec': 'Diciembre',
        'calendar.previousMonth': 'Mes anterior',
        'calendar.nextMonth': 'Mes siguiente',
        'notification.markRead': 'Marcar como leído',
        'notification.viewEmails': 'Ver correos',
        'notification.restartNow': 'Reiniciar ahora',
        'generic.apply': 'Aplicar',
        'generic.cancel': 'Cancelar',
        'generic.save': 'Guardar',
        'generic.options': 'Opciones',
        'generic.settings': 'Configuración',
        'menu.file': 'Archivo',
        'menu.edit': 'Editar',
        'menu.view': 'Ver',
        'menu.help': 'Ayuda',
        'dialog.confirm': 'Confirmar',
        'dialog.warning': 'Advertencia',
        'dialog.error': 'Error',
        'dialog.success': 'Éxito',
      },
      fr: {
        'system.start': 'Démarrer',
        'system.search': 'Rechercher...',
        'system.taskView': 'Affichage des tâches',
        'system.restoreWindow': 'Restaurer {windowName}',
        'system.closeWindow': 'Fermer {windowName}',
        'system.maximizeWindow': 'Agrandir {windowName}',
        'system.minimizeWindow': 'Réduire {windowName}',
        'system.pinWindow': 'Épingler {windowName}',
        'system.unpinWindow': 'Désépingler {windowName}',
        'system.volume': 'Volume',
        'system.mute': 'Muet',
        'system.unmute': 'Activer le son',
        'system.network': 'Réseau',
        'system.connected': 'Connecté',
        'system.disconnected': 'Déconnecté',
        'system.wifi': 'Wi-Fi',
        'system.ethernet': 'Ethernet',
        'system.noNetwork': 'Aucun réseau',
        'system.battery': 'Batterie',
        'system.charging': 'En charge',
        'system.notCharging': 'Non en charge',
        'system.quickSettings': 'Paramètres rapides',
        'system.notifications': 'Notifications',
        'system.noNewNotifications': 'Pas de nouvelles notifications',
        'system.clearAll': 'Tout effacer',
        'setting.wifi': 'Wi-Fi',
        'setting.bluetooth': 'Bluetooth',
        'setting.brightness': 'Luminosité',
        'setting.focusMode': 'Mode Concentration',
        'setting.language': 'Langue',
        'setting.doNotDisturb': 'Ne pas déranger',
        'setting.darkMode': 'Mode sombre',
        'setting.orientationLock': 'Verrouillage de l\'orientation',
        'setting.powerSaving': 'Économie d\'énergie',
        'time.format': '{hour}:{minute}:{second}',
        'date.formatLong': '{dayOfWeek}, {day} {month} {year}',
        'date.formatShort': '{day}/{month}/{year}',
        'date.today': 'Aujourd\'hui',
        'date.day.mon': 'Lun', 'date.day.tue': 'Mar', 'date.day.wed': 'Mer', 'date.day.thu': 'Jeu', 'date.day.fri': 'Ven', 'date.day.sat': 'Sam', 'date.day.sun': 'Dim',
        'date.month.jan': 'Janvier', 'date.month.feb': 'Février', 'date.month.mar': 'Mars', 'date.month.apr': 'Avril', 'date.month.may': 'Mai', 'date.month.jun': 'Juin',
        'date.month.jul': 'Juillet', 'date.month.aug': 'Août', 'date.month.sep': 'Septembre', 'date.month.oct': 'Octobre', 'date.month.nov': 'Novembre', 'date.month.dec': 'Décembre',
        'calendar.previousMonth': 'Mois précédent',
        'calendar.nextMonth': 'Mois suivant',
        'notification.markRead': 'Marquer comme lu',
        'notification.viewEmails': 'Voir les e-mails',
        'notification.restartNow': 'Redémarrer maintenant',
        'generic.apply': 'Appliquer',
        'generic.cancel': 'Annuler',
        'generic.save': 'Enregistrer',
        'generic.options': 'Options',
        'generic.settings': 'Paramètres',
        'menu.file': 'Fichier',
        'menu.edit': 'Éditer',
        'menu.view': 'Affichage',
        'menu.help': 'Aide',
        'dialog.confirm': 'Confirmer',
        'dialog.warning': 'Avertissement',
        'dialog.error': 'Erreur',
        'dialog.success': 'Succès',
      },
      de: {
        'system.start': 'Start',
        'system.search': 'Suchen...',
        'system.taskView': 'Task-Ansicht',
        'system.restoreWindow': 'Wiederherstellen {windowName}',
        'system.closeWindow': 'Schließen {windowName}',
        'system.maximizeWindow': 'Maximieren {windowName}',
        'system.minimizeWindow': 'Minimieren {windowName}',
        'system.pinWindow': 'Anheften {windowName}',
        'system.unpinWindow': 'Lösen {windowName}',
        'system.volume': 'Lautstärke',
        'system.mute': 'Stummschalten',
        'system.unmute': 'Stummschaltung aufheben',
        'system.network': 'Netzwerk',
        'system.connected': 'Verbunden',
        'system.disconnected': 'Nicht verbunden',
        'system.wifi': 'WLAN',
        'system.ethernet': 'Ethernet',
        'system.noNetwork': 'Kein Netzwerk',
        'system.battery': 'Akku',
        'system.charging': 'Ladevorgang läuft',
        'system.notCharging': 'Nicht geladen',
        'system.quickSettings': 'Schnelleinstellungen',
        'system.notifications': 'Benachrichtigungen',
        'system.noNewNotifications': 'Keine neuen Benachrichtigungen',
        'system.clearAll': 'Alle löschen',
        'setting.wifi': 'WLAN',
        'setting.bluetooth': 'Bluetooth',
        'setting.brightness': 'Helligkeit',
        'setting.focusMode': 'Fokusmodus',
        'setting.language': 'Sprache',
        'setting.doNotDisturb': 'Nicht stören',
        'setting.darkMode': 'Dunkler Modus',
        'setting.orientationLock': 'Bildschirmausrichtung sperren',
        'setting.powerSaving': 'Energiesparmodus',
        'time.format': '{hour}:{minute}:{second}',
        'date.formatLong': '{dayOfWeek}, {day}. {month} {year}',
        'date.formatShort': '{day}.{month}.{year}',
        'date.today': 'Heute',
        'date.day.mon': 'Mo', 'date.day.tue': 'Di', 'date.day.wed': 'Mi', 'date.day.thu': 'Do', 'date.day.fri': 'Fr', 'date.day.sat': 'Sa', 'date.day.sun': 'So',
        'date.month.jan': 'Januar', 'date.month.feb': 'Februar', 'date.month.mar': 'März', 'date.month.apr': 'April', 'date.month.may': 'Mai', 'date.month.jun': 'Juni',
        'date.month.jul': 'Juli', 'date.month.aug': 'August', 'date.month.sep': 'September', 'date.month.oct': 'Oktober', 'date.month.nov': 'November', 'date.month.dec': 'Dezember',
        'calendar.previousMonth': 'Vorheriger Monat',
        'calendar.nextMonth': 'Nächster Monat',
        'notification.markRead': 'Als gelesen markieren',
        'notification.viewEmails': 'E-Mails anzeigen',
        'notification.restartNow': 'Jetzt neu starten',
        'generic.apply': 'Anwenden',
        'generic.cancel': 'Abbrechen',
        'generic.save': 'Speichern',
        'generic.options': 'Optionen',
        'generic.settings': 'Einstellungen',
        'menu.file': 'Datei',
        'menu.edit': 'Bearbeiten',
        'menu.view': 'Ansicht',
        'menu.help': 'Hilfe',
        'dialog.confirm': 'Bestätigen',
        'dialog.warning': 'Warnung',
        'dialog.error': 'Fehler',
        'dialog.success': 'Erfolg',
      },
      it: {
        'system.start': 'Avvio',
        'system.search': 'Cerca...',
        'system.taskView': 'Visualizzazione attività',
        'system.restoreWindow': 'Ripristina {windowName}',
        'system.closeWindow': 'Chiudi {windowName}',
        'system.maximizeWindow': 'Massimizza {windowName}',
        'system.minimizeWindow': 'Minimizza {windowName}',
        'system.pinWindow': 'Fissa {windowName}',
        'system.unpinWindow': 'Sgancia {windowName}',
        'system.volume': 'Volume',
        'system.mute': 'Muto',
        'system.unmute': 'Attiva audio',
        'system.network': 'Rete',
        'system.connected': 'Connesso',
        'system.disconnected': 'Disconnesso',
        'system.wifi': 'Wi-Fi',
        'system.ethernet': 'Ethernet',
        'system.noNetwork': 'Nessuna rete',
        'system.battery': 'Batteria',
        'system.charging': 'In carica',
        'system.notCharging': 'Non in carica',
        'system.quickSettings': 'Impostazioni rapide',
        'system.notifications': 'Notifiche',
        'system.noNewNotifications': 'Nessuna nuova notifica',
        'system.clearAll': 'Cancella tutto',
        'setting.wifi': 'Wi-Fi',
        'setting.bluetooth': 'Bluetooth',
        'setting.brightness': 'Luminosità',
        'setting.focusMode': 'Modalità concentrazione',
        'setting.language': 'Lingua',
        'setting.doNotDisturb': 'Non disturbare',
        'setting.darkMode': 'Modalità scura',
        'setting.orientationLock': 'Blocco orientamento',
        'setting.powerSaving': 'Risparmio energetico',
        'time.format': '{hour}:{minute}:{second}',
        'date.formatLong': '{dayOfWeek}, {day} {month} {year}',
        'date.formatShort': '{day}/{dayOfMonth}/{year}',
        'date.today': 'Oggi',
        'date.day.mon': 'Lun', 'date.day.tue': 'Mar', 'date.day.wed': 'Mer', 'date.day.thu': 'Gio', 'date.day.fri': 'Ven', 'date.day.sat': 'Sab', 'date.day.sun': 'Dom',
        'date.month.jan': 'Gennaio', 'date.month.feb': 'Febbraio', 'date.month.mar': 'Marzo', 'date.month.apr': 'Aprile', 'date.month.may': 'Maggio', 'date.month.jun': 'Giugno',
        'date.month.jul': 'Luglio', 'date.month.aug': 'Agosto', 'date.month.sep': 'Settembre', 'date.month.oct': 'Ottobre', 'date.month.nov': 'Novembre', 'date.month.dec': 'Dicembre',
        'calendar.previousMonth': 'Mese precedente',
        'calendar.nextMonth': 'Mese successivo',
        'notification.markRead': 'Segna come letto',
        'notification.viewEmails': 'Visualizza email',
        'notification.restartNow': 'Riavvia ora',
        'generic.apply': 'Applica',
        'generic.cancel': 'Annulla',
        'generic.save': 'Salva',
        'generic.options': 'Opzioni',
        'generic.settings': 'Impostazioni',
        'menu.file': 'File',
        'menu.edit': 'Modifica',
        'menu.view': 'Visualizza',
        'menu.help': 'Aiuto',
        'dialog.confirm': 'Conferma',
        'dialog.warning': 'Avviso',
        'dialog.error': 'Errore',
        'dialog.success': 'Successo',
      },
    };

    let translatedString = translations[currentLanguage]?.[key] || translations['en'][key] || key;

    if (args) {
      for (const argKey in args) {
        translatedString = translatedString.replace(`{${argKey}}`, String(args[argKey]));
      }
    }
    return translatedString;
  }, [currentLanguage]);

  return {
    systemStatus,
    setBatteryLevel,
    setChargingStatus,
    setRemainingBatteryTime,
    setNetworkConnection,
    setNetworkType,
    setNetworkSsid,
    setVolume,
    toggleMute,
    toggleWifi,
    toggleBluetooth,
    setBrightness,
    toggleFocusMode,
    toggleDND,
    toggleDarkMode,
    toggleScreenOrientationLock,
    togglePowerSavingMode,
    markNotificationAsRead,
    addNotification,
    removeNotification,
    clearAllNotifications,
    currentLanguage,
    setCurrentLanguage,
    availableLanguages,
    t,
  };
};

interface TaskbarProps {
  minimizedWindows: Feature[];
  onRestore: (id: string) => void;
  onClose: (id: string) => void;
  onMaximize: (id: string) => void;
  onMinimize: (id: string) => void;
  onPin: (id: string) => void;
  onUnpin: (id: string) => void;
  pinnedApps: string[];
  onToggleStartMenu: () => void;
  onToggleTaskView: () => void;
  onSearch: (query: string) => void;
}

export const Taskbar: React.FC<TaskbarProps> = ({
  minimizedWindows,
  onRestore,
  onClose,
  onMaximize,
  onMinimize,
  onPin,
  onUnpin,
  pinnedApps,
  onToggleStartMenu,
  onToggleTaskView,
  onSearch,
}) => {
  const {
    systemStatus,
    setVolume,
    toggleMute,
    toggleWifi,
    toggleBluetooth,
    setBrightness,
    toggleFocusMode,
    toggleDND,
    toggleDarkMode,
    toggleScreenOrientationLock,
    togglePowerSavingMode,
    markNotificationAsRead,
    clearAllNotifications,
    currentLanguage,
    setCurrentLanguage,
    availableLanguages,
    t,
  } = useSystemContext();

  const [showSystemTrayPanel, setShowSystemTrayPanel] = useState<boolean>(false);
  const [showNotificationCenter, setShowNotificationCenter] = useState<boolean>(false);
  const [showLanguagePicker, setShowLanguagePicker] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeContextMenu, setActiveContextMenu] = useState<string | null>(null);
  const [contextMenuPosition, setContextMenuPosition] = useState<{ x: number, y: number } | null>(null);
  const [currentCalendarMonth, setCurrentCalendarMonth] = useState<Date>(new Date());

  const systemTrayRef = useRef<HTMLDivElement>(null);
  const notificationCenterRef = useRef<HTMLDivElement>(null);
  const languagePickerRef = useRef<HTMLDivElement>(null);
  const taskbarRef = useRef<HTMLDivElement>(null);

  const handleToggleSystemTrayPanel = useCallback(() => {
    setShowSystemTrayPanel(prev => !prev);
    setShowNotificationCenter(false);
    setShowLanguagePicker(false);
    setActiveContextMenu(null);
  }, []);

  const handleToggleNotificationCenter = useCallback(() => {
    setShowNotificationCenter(prev => !prev);
    setShowSystemTrayPanel(false);
    setShowLanguagePicker(false);
    setActiveContextMenu(null);
  }, []);

  const handleToggleLanguagePicker = useCallback(() => {
    setShowLanguagePicker(prev => !prev);
    setShowSystemTrayPanel(false);
    setShowNotificationCenter(false);
    setActiveContextMenu(null);
  }, []);

  const handleClickOutside = useCallback((event: MouseEvent) => {
    if (systemTrayRef.current && !systemTrayRef.current.contains(event.target as Node)) {
      setShowSystemTrayPanel(false);
    }
    if (notificationCenterRef.current && !notificationCenterRef.current.contains(event.target as Node)) {
      setShowNotificationCenter(false);
    }
    if (languagePickerRef.current && !languagePickerRef.current.contains(event.target as Node)) {
      setShowLanguagePicker(false);
    }
    if (activeContextMenu && taskbarRef.current && !taskbarRef.current.contains(event.target as Node)) {
      setActiveContextMenu(null);
    }
  }, [activeContextMenu]);

  useEffect(() => {
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [handleClickOutside]);

  const handleSearchChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(event.target.value);
  }, []);

  const handleSearchSubmit = useCallback((event: React.FormEvent) => {
    event.preventDefault();
    onSearch(searchQuery);
  }, [onSearch, searchQuery]);

  const handleWindowContextMenu = useCallback((event: React.MouseEvent, featureId: string) => {
    event.preventDefault();
    event.stopPropagation();
    setActiveContextMenu(featureId);
    setContextMenuPosition({ x: event.clientX, y: event.clientY });
    setShowSystemTrayPanel(false);
    setShowNotificationCenter(false);
    setShowLanguagePicker(false);
  }, []);

  const closeContextMenu = useCallback(() => {
    setActiveContextMenu(null);
  }, []);

  const handleContextMenuAction = useCallback((action: 'restore' | 'close' | 'maximize' | 'minimize' | 'pin' | 'unpin', featureId: string) => {
    closeContextMenu();
    switch (action) {
      case 'restore': onRestore(featureId); break;
      case 'close': onClose(featureId); break;
      case 'maximize': onMaximize(featureId); break;
      case 'minimize': onMinimize(featureId); break;
      case 'pin': onPin(featureId); break;
      case 'unpin': onUnpin(featureId); break;
      default: break;
    }
  }, [closeContextMenu, onClose, onMaximize, onMinimize, onPin, onUnpin, onRestore]);

  const getFormattedTime = useCallback(() => {
    const date = systemStatus.time;
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    return t('time.format', { hour: hours, minute: minutes, second: seconds });
  }, [systemStatus.time, t]);

  const getFormattedDateLong = useCallback(() => {
    const date = systemStatus.time;
    const options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' };
    const dateString = new Intl.DateTimeFormat(currentLanguage, options).format(date);
    return dateString;
  }, [systemStatus.time, currentLanguage]);

  const getDayOfWeekShort = useCallback((date: Date) => {
    const options: Intl.DateTimeFormatOptions = { weekday: 'short' };
    return new Intl.DateTimeFormat(currentLanguage, options).format(date);
  }, [currentLanguage]);

  const getMonthNameLong = useCallback((date: Date) => {
    const options: Intl.DateTimeFormatOptions = { month: 'long' };
    return new Intl.DateTimeFormat(currentLanguage, options).format(date);
  }, [currentLanguage]);

  const getDaysInMonth = useCallback((year: number, month: number) => new Date(year, month + 1, 0).getDate(), []);

  const getFirstDayOfMonth = useCallback((year: number, month: number) => new Date(year, month, 1).getDay(), []);

  const navigateMonth = useCallback((direction: 'prev' | 'next') => {
    setCurrentCalendarMonth(prevDate => {
      const newDate = new Date(prevDate);
      newDate.setMonth(prevDate.getMonth() + (direction === 'next' ? 1 : -1));
      return newDate;
    });
  }, []);

  const generateCalendarDays = useCallback(() => {
    const year = currentCalendarMonth.getFullYear();
    const month = currentCalendarMonth.getMonth();
    const daysInMonth = getDaysInMonth(year, month);
    const firstDayIndex = getFirstDayOfMonth(year, month);
    const startingDay = firstDayIndex === 0 ? 6 : firstDayIndex - 1;

    const prevMonthDays = getDaysInMonth(year, month - 1);
    const calendarDays: { day: number; isCurrentMonth: boolean; isToday: boolean; date: Date }[] = [];

    for (let i = startingDay - 1; i >= 0; i--) {
      calendarDays.push({
        day: prevMonthDays - i,
        isCurrentMonth: false,
        isToday: false,
        date: new Date(year, month - 1, prevMonthDays - i)
      });
    }

    const today = new Date();
    for (let i = 1; i <= daysInMonth; i++) {
      const date = new Date(year, month, i);
      calendarDays.push({
        day: i,
        isCurrentMonth: true,
        isToday: date.toDateString() === today.toDateString(),
        date: date
      });
    }

    const remainingSlots = 42 - calendarDays.length;
    for (let i = 1; i <= remainingSlots; i++) {
      calendarDays.push({
        day: i,
        isCurrentMonth: false,
        isToday: false,
        date: new Date(year, month + 1, i)
      });
    }
    return calendarDays;
  }, [currentCalendarMonth, getDaysInMonth, getFirstDayOfMonth]);

  const quickSettings: QuickSettingToggle[] = useMemo(() => [
    {
      id: 'wifi',
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8.288 15.038a5.5 5.5 0 017.424 0M15.712 18.038a8.5 8.5 0 00-11.424 0M4.288 12.038a2.5 2.5 0 013.424 0"></path>
        </svg>
      ),
      label: t('setting.wifi'),
      isActive: systemStatus.isWifiEnabled,
      onToggle: toggleWifi,
      tooltip: systemStatus.isWifiEnabled ? t('setting.wifi') + ' (' + t('system.connected') + ')' : t('setting.wifi') + ' (' + t('system.disconnected') + ')',
      ariaLabel: systemStatus.isWifiEnabled ? t('setting.wifi') + ' ' + t('system.connected') : t('setting.wifi') + ' ' + t('system.disconnected'),
    },
    {
      id: 'bluetooth',
      icon: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
          <path fillRule="evenodd" d="M5.526 2.016A1 1 0 016 2.5v15a1 1 0 01-1.474.984l-2.735-1.368A1 1 0 011 16.03V3.97a1 1 0 01.791-.984l2.735-1.368zM15 11a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd"></path><path fillRule="evenodd" d="M14.53 17.53a1 1 0 01-1.414 0l-4.879-4.881A1.001 1.001 0 018 12.115V13a1 1 0 001 1h.01a1 1 0 001-1v-.885l4.379 4.379a1 1 0 010 1.414zM8.01 7.885V7a1 1 0 112 0v.885l4.379-4.379a1 1 0 111.414 1.414l-4.879 4.88A1.001 1.001 0 018 7.885z" clipRule="evenodd"></path>
        </svg>
      ),
      label: t('setting.bluetooth'),
      isActive: systemStatus.isBluetoothEnabled,
      onToggle: toggleBluetooth,
      tooltip: systemStatus.isBluetoothEnabled ? t('setting.bluetooth') + ' (' + t('system.connected') + ')' : t('setting.bluetooth') + ' (' + t('system.disconnected') + ')',
      ariaLabel: systemStatus.isBluetoothEnabled ? t('setting.bluetooth') + ' ' + t('system.connected') : t('setting.bluetooth') + ' ' + t('system.disconnected'),
    },
    {
      id: 'focusMode',
      icon: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 102 0V8a1 1 0 00-.445-.832l-2-1a1 1 0 00-1.11 1.664L8.555 9H11a1 1 0 100-2H9.555z" clipRule="evenodd"></path>
        </svg>
      ),
      label: t('setting.focusMode'),
      isActive: systemStatus.focusModeActive,
      onToggle: toggleFocusMode,
      tooltip: systemStatus.focusModeActive ? t('setting.focusMode') + ' (' + t('system.connected') + ')' : t('setting.focusMode') + ' (' + t('system.disconnected') + ')',
      ariaLabel: systemStatus.focusModeActive ? t('setting.focusMode') + ' ' + t('system.connected') : t('setting.focusMode') + ' ' + t('system.disconnected'),
    },
    {
      id: 'doNotDisturb',
      icon: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
          <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2h2a1 1 0 100-2H9z" clipRule="evenodd"></path>
        </svg>
      ),
      label: t('setting.doNotDisturb'),
      isActive: systemStatus.isDNDActive,
      onToggle: toggleDND,
      tooltip: systemStatus.isDNDActive ? t('setting.doNotDisturb') + ' (On)' : t('setting.doNotDisturb') + ' (Off)',
      ariaLabel: systemStatus.isDNDActive ? t('setting.doNotDisturb') + ' ' + t('system.connected') : t('setting.doNotDisturb') + ' ' + t('system.disconnected'),
    },
    {
      id: 'darkMode',
      icon: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
          <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z"></path>
        </svg>
      ),
      label: t('setting.darkMode'),
      isActive: systemStatus.isDarkMode,
      onToggle: toggleDarkMode,
      tooltip: systemStatus.isDarkMode ? t('setting.darkMode') + ' (On)' : t('setting.darkMode') + ' (Off)',
      ariaLabel: systemStatus.isDarkMode ? t('setting.darkMode') + ' ' + t('system.connected') : t('setting.darkMode') + ' ' + t('system.disconnected'),
    },
    {
      id: 'orientationLock',
      icon: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM7 9a1 1 0 000 2h6a1 1 0 100-2H7z" clipRule="evenodd"></path>
        </svg>
      ),
      label: t('setting.orientationLock'),
      isActive: systemStatus.screenOrientationLocked,
      onToggle: toggleScreenOrientationLock,
      tooltip: systemStatus.screenOrientationLocked ? t('setting.orientationLock') + ' (On)' : t('setting.orientationLock') + ' (Off)',
      ariaLabel: systemStatus.screenOrientationLocked ? t('setting.orientationLock') + ' ' + t('system.connected') : t('setting.orientationLock') + ' ' + t('system.disconnected'),
    },
    {
      id: 'powerSaving',
      icon: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 102 0V6z" clipRule="evenodd"></path>
        </svg>
      ),
      label: t('setting.powerSaving'),
      isActive: systemStatus.powerSavingMode,
      onToggle: togglePowerSavingMode,
      tooltip: systemStatus.powerSavingMode ? t('setting.powerSaving') + ' (On)' : t('setting.powerSaving') + ' (Off)',
      ariaLabel: systemStatus.powerSavingMode ? t('setting.powerSaving') + ' ' + t('system.connected') : t('setting.powerSaving') + ' ' + t('system.disconnected'),
    },
  ], [
    systemStatus.isWifiEnabled, toggleWifi,
    systemStatus.isBluetoothEnabled, toggleBluetooth,
    systemStatus.focusModeActive, toggleFocusMode,
    systemStatus.isDNDActive, toggleDND,
    systemStatus.isDarkMode, toggleDarkMode,
    systemStatus.screenOrientationLocked, toggleScreenOrientationLock,
    systemStatus.powerSavingMode, togglePowerSavingMode, t
  ]);

  const newNotificationsCount = useMemo(() => systemStatus.notifications.filter(n => !n.read).length, [systemStatus.notifications]);

  return (
    <div className="absolute bottom-0 left-0 right-0 h-12 bg-slate-900/80 backdrop-blur-sm border-t border-slate-700 flex items-center px-2 gap-1 z-[999] min-w-[768px]" role="toolbar" aria-label={t('system.start')} ref={taskbarRef}>
      <button
        onClick={onToggleStartMenu}
        className="h-10 w-10 flex items-center justify-center rounded-md bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75 transition-colors duration-200"
        title={t('system.start')}
        aria-label={t('system.start')}
        tabIndex={0}
      >
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
          <path d="M2 3a1 1 0 011-1h2.153a1 1 0 01.986.836l.74 1.948A1 1 0 018.827 6H15a1 1 0 011 1v5a1 1 0 01-1 1H3a1 1 0 01-1-1V3z"></path>
        </svg>
      </button>

      <form onSubmit={handleSearchSubmit} className="flex-grow max-w-xs mx-2" role="search">
        <label htmlFor="taskbar-search" className="sr-only">{t('system.search')}</label>
        <div className="relative">
          <input
            id="taskbar-search"
            type="text"
            value={searchQuery}
            onChange={handleSearchChange}
            placeholder={t('system.search')}
            className="w-full h-8 px-3 pl-10 rounded-md bg-slate-800 focus:bg-slate-700 border border-transparent focus:border-blue-500 text-slate-200 text-sm placeholder-slate-400 focus:outline-none transition-colors duration-200"
            aria-label={t('system.search')}
            role="searchbox"
            tabIndex={0}
          />
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <svg className="h-5 w-5 text-slate-400" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
              <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd"></path>
            </svg>
          </div>
        </div>
      </form>

      <div className="flex items-center gap-1">
        {pinnedApps.map(appId => {
          const appFeature = minimizedWindows.find(f => f.id === appId) || {
            id: appId,
            name: appId.charAt(0).toUpperCase() + appId.slice(1).replace(/([A-Z])/g, ' $1').trim(),
            icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"></path></svg>,
          };

          const isActive = minimizedWindows.some(f => f.id === appId);

          return (
            <button
              key={`pinned-${appFeature.id}`}
              onClick={() => onRestore(appFeature.id)}
              onContextMenu={(e) => handleWindowContextMenu(e, appFeature.id)}
              className={`h-10 w-10 flex items-center justify-center rounded-md ${isActive ? 'bg-blue-700' : 'bg-slate-700 hover:bg-slate-600'} text-slate-200 transition-colors duration-200 relative focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75`}
              title={appFeature.name}
              aria-label={appFeature.name}
              aria-pressed={isActive}
              role="menuitem"
              tabIndex={0}
            >
              <div className="w-5 h-5">{appFeature.icon}</div>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-1">
        {minimizedWindows.map(feature => (
          <button
            key={feature.id}
            onClick={() => onRestore(feature.id)}
            onContextMenu={(e) => handleWindowContextMenu(e, feature.id)}
            className="h-10 px-3 flex items-center gap-2 rounded-md bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm relative transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75"
            title={t('system.restoreWindow', { windowName: feature.name })}
            aria-label={t('system.restoreWindow', { windowName: feature.name })}
            role="menuitem"
            tabIndex={0}
          >
            <div className="w-5 h-5">{feature.icon}</div>
            <span>{feature.name}</span>
            {activeContextMenu === feature.id && contextMenuPosition && (
              <div
                className="taskbar-context-menu absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 bg-slate-800 rounded-md shadow-lg py-1 z-[1000] border border-slate-700"
                style={{ top: contextMenuPosition.y, left: contextMenuPosition.x }}
                role="menu"
                aria-orientation="vertical"
              >
                <button
                  onClick={(e) => { e.stopPropagation(); handleContextMenuAction('restore', feature.id); }}
                  className="block w-full text-left px-4 py-2 text-sm text-slate-200 hover:bg-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  role="menuitem"
                  tabIndex={0}
                >
                  {t('system.restoreWindow', { windowName: feature.name })}
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); handleContextMenuAction('maximize', feature.id); }}
                  className="block w-full text-left px-4 py-2 text-sm text-slate-200 hover:bg-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  role="menuitem"
                  tabIndex={0}
                >
                  {t('system.maximizeWindow', { windowName: feature.name })}
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); handleContextMenuAction('minimize', feature.id); }}
                  className="block w-full text-left px-4 py-2 text-sm text-slate-200 hover:bg-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  role="menuitem"
                  tabIndex={0}
                >
                  {t('system.minimizeWindow', { windowName: feature.name })}
                </button>
                <div className="border-t border-slate-700 my-1"></div>
                {pinnedApps.includes(feature.id) ? (
                  <button
                    onClick={(e) => { e.stopPropagation(); handleContextMenuAction('unpin', feature.id); }}
                    className="block w-full text-left px-4 py-2 text-sm text-slate-200 hover:bg-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    role="menuitem"
                    tabIndex={0}
                  >
                    {t('system.unpinWindow', { windowName: feature.name })}
                  </button>
                ) : (
                  <button
                    onClick={(e) => { e.stopPropagation(); handleContextMenuAction('pin', feature.id); }}
                    className="block w-full text-left px-4 py-2 text-sm text-slate-200 hover:bg-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    role="menuitem"
                    tabIndex={0}
                  >
                    {t('system.pinWindow', { windowName: feature.name })}
                  </button>
                )}
                <div className="border-t border-slate-700 my-1"></div>
                <button
                  onClick={(e) => { e.stopPropagation(); handleContextMenuAction('close', feature.id); }}
                  className="block w-full text-left px-4 py-2 text-sm text-red-400 hover:bg-red-900/50 focus:outline-none focus:ring-1 focus:ring-red-500"
                  role="menuitem"
                  tabIndex={0}
                >
                  {t('system.closeWindow', { windowName: feature.name })}
                </button>
              </div>
            )}
          </button>
        ))}
      </div>

      <div className="flex-grow"></div>

      <button
        onClick={onToggleTaskView}
        className="h-10 w-10 flex items-center justify-center rounded-md bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75 transition-colors duration-200"
        title={t('system.taskView')}
        aria-label={t('system.taskView')}
        tabIndex={0}
      >
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
          <path d="M10 3a1 1 0 011 1v12a1 1 0 11-2 0V4a1 1 0 011-1zM4 7a1 1 0 011-1h10a1 1 0 110 2H5a1 1 0 01-1-1zM4 13a1 1 0 011-1h10a1 1 0 110 2H5a1 1 0 01-1-1z"></path>
        </svg>
      </button>

      <div className="relative flex items-center h-full gap-2" ref={systemTrayRef}>
        <div className="flex items-center gap-1 text-slate-300">
          {systemStatus.network.isConnected ? (
            systemStatus.network.type === 'wifi' ? (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" title={t('system.wifi') + ': ' + systemStatus.network.ssid + ' (' + systemStatus.network.signalStrength + '%)'} aria-label={t('system.wifi') + ': ' + systemStatus.network.ssid + ' ' + t('system.connected')}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8.288 15.038a5.5 5.5 0 017.424 0M15.712 18.038a8.5 8.5 0 00-11.424 0M4.288 12.038a2.5 2.5 0 013.424 0"></path>
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" title={t('system.ethernet') + ': ' + systemStatus.network.ipAddress} aria-label={t('system.ethernet') + ' ' + t('system.connected')}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 17.29a3 3 0 00-6 0v2a3 3 0 006 0V9a3 3 0 00-6 0V7a3 3 0 006 0V5a3 3 0 00-6 0V3m6 14.29a3 3 0 00-6 0"></path>
              </svg>
            )
          ) : (
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" title={t('system.disconnected') + ': ' + t('system.noNetwork')} aria-label={t('system.disconnected') + ' ' + t('system.noNetwork')}>
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636"></path>
            </svg>
          )}
        </div>

        <div className="flex items-center gap-1 text-slate-300">
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
            {systemStatus.battery.isCharging ? (
              <path fillRule="evenodd" d="M15.75 3.007V1.5a.75.75 0 00-1.5 0v1.507A6.995 6.995 0 0012 2C9.284 2 7 4.284 7 7v4.5a.75.75 0 001.5 0V7c0-1.789 1.144-3.376 2.872-3.872A4.499 4.499 0 0115 7v4.5a.75.75 0 001.5 0V7c0-.203.011-.405.032-.605a6.953 6.953 0 00.32-1.996V3.007zM11.25 12a.75.75 0 01.75-.75h1.5a.75.75 0 010 1.5H12a.75.75 0 01-.75-.75zM8 12.5a.75.75 0 01.75-.75h1.5a.75.75 0 010 1.5H8.75a.75.75 0 01-.75-.75zM7.25 15a.75.75 0 01.75-.75h1.5a.75.75 0 010 1.5H8a.75.75 0 01-.75-.75z" clipRule="evenodd"></path>
            ) : (
              <path d="M12 2a1 1 0 00-1 1v1H9a1 1 0 00-1 1v13a1 1 0 001 1h6a1 1 0 001-1V5a1 1 0 00-1-1h-2V3a1 1 0 00-1-1h-2zm-1 2h2v1h-2V4zm-1 1h6v12H9V5zm7 13v2a1 1 0 01-1 1H9a1 1 0 01-1-1v-2h8z"></path>
            )}
          </svg>
          <span className="text-sm" title={`${t('system.battery')}: ${systemStatus.battery.level}% ${systemStatus.battery.isCharging ? t('system.charging') : t('system.notCharging')} ${systemStatus.battery.remainingTime ? `(${systemStatus.battery.remainingTime})` : ''}`}
            aria-label={`${t('system.battery')}: ${systemStatus.battery.level}% ${systemStatus.battery.isCharging ? t('system.charging') : t('system.notCharging')}`}
          >
            {systemStatus.battery.level}%
          </span>
        </div>

        <button
          onClick={toggleMute}
          className="h-10 px-2 flex items-center justify-center rounded-md hover:bg-slate-700 text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75 transition-colors duration-200"
          title={systemStatus.isMuted ? t('system.unmute') : t('system.mute')}
          aria-label={systemStatus.isMuted ? t('system.unmute') : t('system.mute')}
          tabIndex={0}
        >
          {systemStatus.isMuted ? (
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
              <path fillRule="evenodd" d="M9.383 3.091A1 1 0 0110 2v16a1 1 0 01-1.383.909L4.383 16H2a1 1 0 01-1-1V5a1 1 0 011-1h2.383L9.383 3.091zm7.043 7.043a1 1 0 010 1.414l-2.121 2.121a1 1 0 01-1.414 0L10 12.121l-2.121 2.121a1 1 0 01-1.414 0L4.343 12.121a1 1 0 010-1.414L6.464 8.586a1 1 0 011.414 0L10 10.879l2.121-2.121a1 1 0 011.414 0l2.122 2.121z" clipRule="evenodd"></path>
            </svg>
          ) : systemStatus.volume > 50 ? (
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
              <path fillRule="evenodd" d="M9.383 3.091A1 1 0 0110 2v16a1 1 0 01-1.383.909L4.383 16H2a1 1 0 01-1-1V5a1 1 0 011-1h2.383L9.383 3.091zM11.5 8.5a.5.5 0 01.5.5v2a.5.5 0 01-1 0V9a.5.5 0 01.5-.5zM14 7.5a.5.5 0 01.5.5v4a.5.5 0 01-1 0V8a.5.5 0 01.5-.5zM16.5 6.5a.5.5 0 01.5.5v6a.5.5 0 01-1 0v-6a.5.5 0 01.5-.5z" clipRule="evenodd"></path>
            </svg>
          ) : systemStatus.volume > 0 ? (
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
              <path fillRule="evenodd" d="M9.383 3.091A1 1 0 0110 2v16a1 1 0 01-1.383.909L4.383 16H2a1 1 0 01-1-1V5a1 1 0 011-1h2.383L9.383 3.091zM11.5 8.5a.5.5 0 01.5.5v2a.5.5 0 01-1 0V9a.5.5 0 01.5-.5z" clipRule="evenodd"></path>
            </svg>
          ) : (
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
              <path fillRule="evenodd" d="M9.383 3.091A1 1 0 0110 2v16a1 1 0 01-1.383.909L4.383 16H2a1 1 0 01-1-1V5a1 1 0 011-1h2.383L9.383 3.091z" clipRule="evenodd"></path>
            </svg>
          )}
        </button>

        <button
          onClick={handleToggleSystemTrayPanel}
          className="h-10 px-3 flex flex-col items-center justify-center rounded-md hover:bg-slate-700 text-slate-200 text-xs leading-none focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75 transition-colors duration-200"
          aria-expanded={showSystemTrayPanel}
          aria-controls="system-tray-panel"
          tabIndex={0}
        >
          <span className="text-sm">{getFormattedTime()}</span>
          <span className="text-xs text-slate-400">{getFormattedDateLong()}</span>
        </button>

        <button
          onClick={handleToggleLanguagePicker}
          className="h-10 px-2 flex items-center justify-center rounded-md hover:bg-slate-700 text-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75 transition-colors duration-200"
          title={t('setting.language') + ': ' + (availableLanguages.find(lang => lang.code === currentLanguage)?.name || currentLanguage)}
          aria-label={t('setting.language') + ': ' + (availableLanguages.find(lang => lang.code === currentLanguage)?.name || currentLanguage)}
          aria-expanded={showLanguagePicker}
          aria-controls="language-picker-panel"
          tabIndex={0}
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.5 14a18.022 18.022 0 01-3.5-2.5m10.048 2.5a18.022 18.022 0 00-7.5 0m12.048 2.5a18.022 18.022 0 00-7.5 0m7.5-12.5a18.022 18.022 0 00-7.5 0M9 20h6a1 1 0 001-1v-4a1 1 0 00-1-1H9a1 1 0 00-1 1v4a1 1 0 001 1zM3 10a1 1 0 011-1h12a1 1 0 011 1v4a1 1 0 01-1 1H4a1 1 0 01-1-1v-4z"></path>
          </svg>
          <span className="ml-1 uppercase text-xs">{currentLanguage}</span>
        </button>

        <button
          onClick={handleToggleNotificationCenter}
          className="h-10 px-2 flex items-center justify-center rounded-md hover:bg-slate-700 text-slate-200 relative focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75 transition-colors duration-200"
          title={t('system.notifications')}
          aria-label={t('system.notifications')}
          aria-expanded={showNotificationCenter}
          aria-controls="notification-center-panel"
          tabIndex={0}
        >
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
            <path d="M10 2a6 6 0 00-6 6v3.586l-.707.707A1 1 0 004 14h12a1 1 0 00.707-1.707L16 11.586V8a6 6 0 00-6-6zM10 18a3 3 0 01-3-3h6a3 3 0 01-3 3z"></path>
          </svg>
          {newNotificationsCount > 0 && (
            <span className="absolute top-1 right-1 bg-red-500 text-white text-xs font-bold rounded-full h-4 w-4 flex items-center justify-center animate-pulse" aria-live="polite" aria-atomic="true">
              {newNotificationsCount}
            </span>
          )}
        </button>

        {showSystemTrayPanel && (
          <div
            id="system-tray-panel"
            className="absolute bottom-full right-0 mb-2 w-80 bg-slate-800 rounded-lg shadow-lg py-2 z-[1000] border border-slate-700 animate-slideUp"
            role="dialog"
            aria-modal="false"
            aria-labelledby="system-tray-title"
          >
            <h3 id="system-tray-title" className="px-4 py-2 text-lg font-semibold text-slate-200 border-b border-slate-700">{t('system.quickSettings')}</h3>
            <div className="p-4 grid grid-cols-3 gap-3">
              {quickSettings.map(setting => (
                <button
                  key={setting.id}
                  onClick={setting.onToggle}
                  className={`flex flex-col items-center justify-center p-3 rounded-md transition-colors duration-200 ${setting.isActive ? 'bg-blue-600 hover:bg-blue-700' : 'bg-slate-700 hover:bg-slate-600'} text-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75`}
                  title={setting.tooltip}
                  aria-label={setting.ariaLabel}
                  aria-pressed={setting.isActive}
                  tabIndex={0}
                >
                  <div className="w-6 h-6 mb-1">{setting.icon}</div>
                  <span>{setting.label}</span>
                </button>
              ))}
            </div>
            <div className="px-4 py-2 border-t border-slate-700">
              <label htmlFor="volume-slider" className="block text-sm text-slate-300 mb-1">{t('system.volume')}: {systemStatus.volume}%</label>
              <input
                id="volume-slider"
                type="range"
                min="0"
                max="100"
                value={systemStatus.volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-full h-2 bg-slate-600 rounded-lg appearance-none cursor-pointer range-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75 accent-blue-500"
                aria-label={t('system.volume')}
                tabIndex={0}
              />
            </div>
            <div className="px-4 py-2 border-t border-slate-700">
              <label htmlFor="brightness-slider" className="block text-sm text-slate-300 mb-1">{t('setting.brightness')}: {systemStatus.brightness}%</label>
              <input
                id="brightness-slider"
                type="range"
                min="0"
                max="100"
                value={systemStatus.brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="w-full h-2 bg-slate-600 rounded-lg appearance-none cursor-pointer range-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75 accent-blue-500"
                aria-label={t('setting.brightness')}
                tabIndex={0}
              />
            </div>
            <div className="px-4 py-2 border-t border-slate-700 text-xs text-slate-400">
              <div className="flex justify-between items-center mb-2">
                <button
                  onClick={() => navigateMonth('prev')}
                  className="p-1 rounded hover:bg-slate-700 text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  aria-label={t('calendar.previousMonth')}
                  tabIndex={0}
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7"></path></svg>
                </button>
                <span className="text-sm font-semibold text-slate-200" role="heading" aria-live="polite" aria-atomic="true">
                  {getMonthNameLong(currentCalendarMonth)} {currentCalendarMonth.getFullYear()}
                </span>
                <button
                  onClick={() => navigateMonth('next')}
                  className="p-1 rounded hover:bg-slate-700 text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  aria-label={t('calendar.nextMonth')}
                  tabIndex={0}
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7"></path></svg>
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-xs text-slate-400 mb-1" role="rowgroup">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, index) => (
                  <span key={day} className="font-medium" role="columnheader">
                    {t(`date.day.${day.toLowerCase()}`)}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1 text-center" role="grid">
                {generateCalendarDays().map((day, index) => (
                  <button
                    key={index}
                    className={`h-6 w-6 flex items-center justify-center rounded-full text-sm transition-colors duration-100
                      ${day.isToday ? 'bg-blue-600 text-white font-bold' :
                        day.isCurrentMonth ? 'text-slate-200 hover:bg-slate-700' : 'text-slate-500 hover:bg-slate-700/50'}
                        focus:outline-none focus:ring-1 focus:ring-blue-500`}
                    aria-label={new Intl.DateTimeFormat(currentLanguage, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(day.date)}
                    tabIndex={day.isCurrentMonth ? 0 : -1}
                  >
                    {day.day}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {showLanguagePicker && (
          <div
            id="language-picker-panel"
            className="absolute bottom-full right-0 mb-2 w-48 bg-slate-800 rounded-lg shadow-lg py-2 z-[1000] border border-slate-700 animate-slideUp"
            role="listbox"
            aria-labelledby="language-picker-label"
          >
            <h3 id="language-picker-label" className="px-4 py-2 text-lg font-semibold text-slate-200 border-b border-slate-700">{t('setting.language')}</h3>
            {availableLanguages.map((lang) => (
              <button
                key={lang.code}
                onClick={() => { setCurrentLanguage(lang.code); setShowLanguagePicker(false); }}
                className={`block w-full text-left px-4 py-2 text-sm ${currentLanguage === lang.code ? 'bg-blue-600 text-white' : 'text-slate-200 hover:bg-slate-700'} focus:outline-none focus:ring-1 focus:ring-blue-500`}
                role="option"
                aria-selected={currentLanguage === lang.code}
                tabIndex={0}
              >
                {lang.name} ({lang.nativeName})
              </button>
            ))}
          </div>
        )}

        {showNotificationCenter && (
          <div
            id="notification-center-panel"
            className="absolute bottom-full right-0 mb-2 w-80 max-h-96 overflow-y-auto bg-slate-800 rounded-lg shadow-lg py-2 z-[1000] border border-slate-700 animate-slideUp"
            role="dialog"
            aria-modal="false"
            aria-labelledby="notification-center-title"
          >
            <div className="flex justify-between items-center px-4 py-2 border-b border-slate-700">
              <h3 id="notification-center-title" className="text-lg font-semibold text-slate-200">{t('system.notifications')}</h3>
              {systemStatus.notifications.length > 0 && (
                <button
                  onClick={clearAllNotifications}
                  className="px-3 py-1 bg-slate-700 hover:bg-slate-600 rounded-md text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75 transition-colors duration-200"
                  aria-label={t('system.clearAll')}
                  tabIndex={0}
                >
                  {t('system.clearAll')}
                </button>
              )}
            </div>
            <div className="p-2">
              {systemStatus.notifications.length === 0 ? (
                <p className="text-slate-400 text-sm px-2 py-4 text-center">{t('system.noNewNotifications')}</p>
              ) : (
                systemStatus.notifications.filter(n => !n.read).length > 0 ? (
                  <>
                    <p className="text-slate-300 text-sm px-2 mt-2 mb-1">New</p>
                    {systemStatus.notifications.filter(n => !n.read).map(notification => (
                      <div
                        key={notification.id}
                        className={`flex items-start gap-3 p-3 mb-2 rounded-md transition-colors duration-200 bg-slate-700 hover:bg-slate-600 cursor-pointer border-l-4 ${notification.priority === 'high' ? 'border-red-500' : notification.priority === 'medium' ? 'border-yellow-500' : 'border-blue-500'}`}
                        onClick={() => {
                          markNotificationAsRead(notification.id);
                          if (notification.action) notification.action();
                        }}
                        role="alert"
                        aria-live="polite"
                        tabIndex={0}
                      >
                        <div className="flex-shrink-0 mt-0.5 text-slate-300">
                          {notification.icon || (
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                            </svg>
                          )}
                        </div>
                        <div className="flex-grow">
                          <p className={`font-semibold text-slate-200`}>
                            {notification.title}
                          </p>
                          <p className={`text-sm text-slate-300`}>
                            {notification.message}
                          </p>
                          <p className="text-xs text-slate-500 mt-1">
                            {new Intl.DateTimeFormat(currentLanguage, { dateStyle: 'medium', timeStyle: 'short' }).format(notification.timestamp)}
                          </p>
                          {notification.actions && notification.actions.length > 0 && (
                            <div className="flex gap-2 mt-2">
                              {notification.actions.map((action, actionIdx) => (
                                <button
                                  key={actionIdx}
                                  onClick={(e) => { e.stopPropagation(); action.handler(); markNotificationAsRead(notification.id); }}
                                  className="px-3 py-1 bg-blue-600 hover:bg-blue-700 rounded-md text-white text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                                  aria-label={action.label}
                                  tabIndex={0}
                                >
                                  {action.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <button
                          onClick={(e) => { e.stopPropagation(); markNotificationAsRead(notification.id); }}
                          className="flex-shrink-0 text-xs px-2 py-1 bg-slate-600 hover:bg-slate-500 rounded-md text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                          aria-label={t('notification.markRead')}
                          tabIndex={0}
                        >
                          {t('notification.markRead')}
                        </button>
                      </div>
                    ))}
                  </>
                ) : null
              )}

              {systemStatus.notifications.filter(n => n.read).length > 0 && (
                <>
                  <p className="text-slate-300 text-sm px-2 mt-4 mb-1">Earlier</p>
                  {systemStatus.notifications.filter(n => n.read).map(notification => (
                    <div
                      key={notification.id}
                      className={`flex items-start gap-3 p-3 mb-2 rounded-md transition-colors duration-200 bg-slate-700/50 hover:bg-slate-600/50 cursor-pointer`}
                      role="alert"
                      aria-live="off"
                      tabIndex={0}
                    >
                      <div className="flex-shrink-0 mt-0.5 text-slate-400">
                        {notification.icon || (
                          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                          </svg>
                        )}
                      </div>
                      <div className="flex-grow">
                        <p className={`font-semibold text-slate-400`}>
                          {notification.title}
                        </p>
                        <p className={`text-sm text-slate-500`}>
                          {notification.message}
                        </p>
                        <p className="text-xs text-slate-600 mt-1">
                          {new Intl.DateTimeFormat(currentLanguage, { dateStyle: 'medium', timeStyle: 'short' }).format(notification.timestamp)}
                        </p>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};