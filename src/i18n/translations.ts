export type Language = 'ar' | 'en';

export interface TranslationDictionary {
  appName: string;
  readOnlyBadge: string;
  nav: {
    networks: string;
    monitoring: string;
    assistant: string;
  };
  env: {
    telegramVerified: string;
    telegramClient: string;
    devFallback: string;
    loadErrorTitle: string;
    retry: string;
  };
  common: {
    unavailable: string;
    disconnected: string;
    connected: string;
    unknown: string;
    loading: string;
    refresh: string;
    cancel: string;
    save: string;
    edit: string;
    delete: string;
    confirm: string;
    close: string;
    lastChecked: string;
    selectNetworkFirst: string;
    goToNetworks: string;
    lightMode: string;
    darkMode: string;
    languageLabel: string;
    activeNetwork: string;
    noActiveNetwork: string;
  };
  networks: {
    title: string;
    subtitle: string;
    emptyTitle: string;
    emptyDescription: string;
    addButton: string;
    openButton: string;
    editButton: string;
    deleteButton: string;
    hostLabel: string;
    portLabel: string;
    userLabel: string;
    identityLabel: string;
    versionLabel: string;
    deleteConfirmTitle: string;
    deleteConfirmBody: string;
    deleteSuccess: string;
  };
  networkForm: {
    addTitle: string;
    editTitle: string;
    securityNote: string;
    nameLabel: string;
    namePlaceholder: string;
    hostLabel: string;
    hostPlaceholder: string;
    portLabel: string;
    usernameLabel: string;
    usernamePlaceholder: string;
    passwordLabel: string;
    passwordEditHint: string;
    passwordPlaceholder: string;
    useTlsLabel: string;
    testButton: string;
    testingButton: string;
    saveButton: string;
    savingButton: string;
    testRequiredHint: string;
    testSuccessTitle: string;
    testErrorTitle: string;
    validation: {
      nameRequired: string;
      hostInvalid: string;
      portInvalid: string;
      usernameRequired: string;
      passwordRequired: string;
    };
  };
  monitoring: {
    title: string;
    subtitle: string;
    autoRefresh: string;
    routerInfoTitle: string;
    routerName: string;
    connectionStatus: string;
    routerOsVersion: string;
    boardName: string;
    architecture: string;
    uptime: string;
    cpuUsage: string;
    ramUsage: string;
    networkStatsTitle: string;
    totalSubscribers: string;
    activeSubscribers: string;
    inactiveSubscribers: string;
    inactiveUnsupportedNote: string;
    throughputCardTitle: string;
    subscribersTitle: string;
    searchSubscribers: string;
    filterAll: string;
    filterActive: string;
    filterInactive: string;
    columns: {
      name: string;
      ip: string;
      mac: string;
      duration: string;
      traffic: string;
      status: string;
      source: string;
    };
    noSubscribers: string;
    noSubscribersFiltered: string;
    vlansTitle: string;
    vlanColumns: {
      name: string;
      vlanId: string;
      interfaceName: string;
      mtu: string;
      state: string;
    };
    vlanRunning: string;
    vlanStopped: string;
    vlanDisabled: string;
    noVlans: string;
    trafficTitle: string;
    interfaceSelect: string;
    currentRx: string;
    currentTx: string;
    noTrafficHistoryTitle: string;
    noTrafficHistoryDesc: string;
    samplesCollected: string;
    disconnectedBannerTitle: string;
    authFailureBannerTitle: string;
  };
  assistant: {
    title: string;
    subtitle: string;
    readOnlyNotice: string;
    suggestedTitle: string;
    suggestedQuestions: string[];
    inputPlaceholder: string;
    sendButton: string;
    thinking: string;
    emptyChatTitle: string;
    emptyChatDesc: string;
    errorBanner: string;
    groundedConnected: string;
    groundedDisconnected: string;
    clearChat: string;
  };
  errors: {
    INVALID_INPUT: string;
    AUTH_FAILED: string;
    CONNECTION_REFUSED: string;
    TIMEOUT: string;
    UNREACHABLE: string;
    ROUTER_TRAP: string;
    PROTOCOL_ERROR: string;
    NOT_FOUND: string;
    TELEGRAM_AUTH_FAILED: string;
    TELEGRAM_INIT_DATA_REQUIRED: string;
    BACKEND_UNAVAILABLE: string;
    GEMINI_ERROR: string;
    GENERIC: string;
  };
  notifications: {
    dropTitle: string;
    recoveredTitle: string;
    openNetwork: string;
    dismiss: string;
    alertsEnabledLabel: string;
    alertsMutedLabel: string;
  };
  simulation: {
    badge: string;
    monitoringDisclaimer: string;
    assistantNotice: string;
    assistantGroundedSimulated: string;
    autoRefresh: string;
    restoreSamples: string;
    restoreSuccess: string;
    addSuccess: string;
    editSuccess: string;
    simulateOffline: string;
    simulateOnline: string;
    statusToggledOffline: string;
    statusToggledOnline: string;
    networksNotice: string;
  };
}

export const translations: Record<Language, TranslationDictionary> = {
  ar: {
    appName: 'NetMind AI',
    readOnlyBadge: 'معاينة واجهة محلية (للقراءة)',
    nav: {
      networks: 'شبكاتي',
      monitoring: 'مراقبة الشبكة',
      assistant: 'المساعد الذكي',
    },
    env: {
      telegramVerified: 'بيئة تيليجرام موثقة',
      telegramClient: 'داخل تيليجرام',
      devFallback: 'وضع المعاينة المحلية (واجهة فقط)',
      loadErrorTitle: 'تعذر تحميل البيانات المحلية',
      retry: 'إعادة المحاولة',
    },
    common: {
      unavailable: 'غير متاح',
      disconnected: 'غير متصل',
      connected: 'متصل',
      unknown: 'لم يُفحص بعد',
      loading: 'جاري التحميل...',
      refresh: 'تحديث',
      cancel: 'إلغاء',
      save: 'حفظ',
      edit: 'تعديل',
      delete: 'حذف',
      confirm: 'تأكيد',
      close: 'إغلاق',
      lastChecked: 'آخر تحديث محاكى',
      selectNetworkFirst: 'اختر شبكة من قائمة شبكاتي أولاً لعرض بيانات المراقبة المحاكاة.',
      goToNetworks: 'الانتقال إلى شبكاتي',
      lightMode: 'الوضع الفاتح',
      darkMode: 'الوضع الداكن',
      languageLabel: 'English',
      activeNetwork: 'الشبكة النشطة',
      noActiveNetwork: 'لا توجد شبكة محددة',
    },
    networks: {
      title: 'شبكاتي',
      subtitle: 'إدارة أجهزة راوتر MikroTik الافتراضية محليًا لاختبار الإضافة والتعديل والحذف والمراقبة.',
      emptyTitle: 'لا توجد شبكات مضافة حتى الآن',
      emptyDescription: 'أضف شبكة محاكاة جديدة أو استعد الشبكات التجريبية الافتراضية لاستعراض لوحة المراقبة.',
      addButton: '+ إضافة شبكة جديدة',
      openButton: 'فتح المراقبة',
      editButton: 'تعديل',
      deleteButton: 'حذف',
      hostLabel: 'العنوان',
      portLabel: 'المنفذ',
      userLabel: 'المستخدم',
      identityLabel: 'هوية الراوتر',
      versionLabel: 'الإصدار',
      deleteConfirmTitle: 'تأكيد حذف الشبكة',
      deleteConfirmBody: 'هل أنت متأكد من حذف هذه الشبكة من قائمة المعاينة المحلية؟ يمكنك استعادة الشبكات الافتراضية لاحقًا.',
      deleteSuccess: 'تم حذف الشبكة بنجاح.',
    },
    networkForm: {
      addTitle: 'إضافة شبكة جديدة',
      editTitle: 'تعديل بيانات الشبكة',
      securityNote: 'تُحفظ التعديلات محليًا في المتصفح للمعاينة فقط دون إرسال كلمات المرور أو الاتصال بخادم خارجي.',
      nameLabel: 'اسم الشبكة',
      namePlaceholder: 'مثال: شبكة الفرع الرئيسي',
      hostLabel: 'عنوان IP للراوتر أو النطاق',
      hostPlaceholder: 'مثال: 192.168.88.1',
      portLabel: 'المنفذ (الافتراضي: 8728)',
      usernameLabel: 'اسم المستخدم (صلاحية قراءة)',
      usernamePlaceholder: 'مثال: monitor_ro',
      passwordLabel: 'كلمة المرور',
      passwordEditHint: 'اتركه فارغًا للاحتفاظ بالقيمة الحالية',
      passwordPlaceholder: 'أدخل كلمة مرور المعاينة',
      useTlsLabel: 'تفعيل خيار API-SSL مشفر (TLS / المنفذ 8729)',
      testButton: 'محاكاة اختبار الاتصال',
      testingButton: 'جاري محاكاة الفحص...',
      saveButton: 'حفظ الشبكة',
      savingButton: 'جاري الحفظ...',
      testRequiredHint: 'يرجى تشغيل محاكاة اختبار الاتصال بنجاح قبل حفظ الشبكة الجديدة (اكتب 0.0.0.0 لمحاكاة تعذر الوصول).',
      testSuccessTitle: 'نجحت محاكاة الاتصال بالراوتر',
      testErrorTitle: 'فشلت محاكاة الاتصال بالراوتر',
      validation: {
        nameRequired: 'يرجى إدخال اسم واضح للشبكة.',
        hostInvalid: 'يرجى إدخال عنوان IP أو اسم نطاق صحيح.',
        portInvalid: 'رقم المنفذ يجب أن يكون بين 1 و 65535.',
        usernameRequired: 'يرجى إدخال اسم مستخدم RouterOS.',
        passwordRequired: 'يرجى إدخال كلمة المرور.',
      },
    },
    monitoring: {
      title: 'مراقبة الشبكة',
      subtitle: 'لوحة مراقبة تفاعلية تعتمد على بيانات محاكاة محلية لراوتر MikroTik.',
      autoRefresh: 'تحديث محاكى كل 6 ث',
      routerInfoTitle: 'معلومات الراوتر',
      routerName: 'اسم الراوتر',
      connectionStatus: 'حالة الاتصال',
      routerOsVersion: 'إصدار RouterOS',
      boardName: 'طراز الجهاز',
      architecture: 'المعمارية',
      uptime: 'مدة التشغيل',
      cpuUsage: 'استهلاك المعالج CPU',
      ramUsage: 'استهلاك الذاكرة RAM',
      networkStatsTitle: 'إحصائيات الشبكة والمشتركين',
      totalSubscribers: 'إجمالي المشتركين',
      activeSubscribers: 'المشتركون المتصلون',
      inactiveSubscribers: 'المشتركون غير المتصلين',
      inactiveUnsupportedNote: 'غير متوفر في هذا المصدر',
      throughputCardTitle: 'حركة الواجهة الحالية',
      subscribersTitle: 'جدول المشتركين',
      searchSubscribers: 'بحث بالاسم أو IP أو MAC...',
      filterAll: 'الكل',
      filterActive: 'متصل',
      filterInactive: 'غير متصل',
      columns: {
        name: 'اسم المشترك',
        ip: 'عنوان IP',
        mac: 'عنوان MAC',
        duration: 'مدة الاتصال',
        traffic: 'حجم الاستهلاك',
        status: 'الحالة',
        source: 'المصدر',
      },
      noSubscribers: 'لا توجد جلسات مشتركين مسجلة لهذه الشبكة المحاكاة.',
      noSubscribersFiltered: 'لا توجد نتائج مطابقة للبحث أو الفلتر الحالي.',
      vlansTitle: 'مراقبة شبكات VLAN',
      vlanColumns: {
        name: 'الاسم',
        vlanId: 'معرّف VLAN ID',
        interfaceName: 'الواجهة الرئيسية',
        mtu: 'MTU',
        state: 'الحالة',
      },
      vlanRunning: 'يعمل',
      vlanStopped: 'متوقف',
      vlanDisabled: 'معطّل',
      noVlans: 'لا توجد واجهات VLAN مهيأة في هذا الملف المحاكى.',
      trafficTitle: 'مراقبة حركة البيانات (Traffic)',
      interfaceSelect: 'الواجهة',
      currentRx: 'التنزيل الحالي (RX)',
      currentTx: 'الرفع الحالي (TX)',
      noTrafficHistoryTitle: 'لا تتوفر بيانات تاريخية للرسم البياني',
      noTrafficHistoryDesc: 'يتوقف تحديث سلسلة حركة البيانات عندما يكون الراوتر المحاكى في حالة غير متصل.',
      samplesCollected: 'القراءات المسجلة',
      disconnectedBannerTitle: 'الراوتر المحاكى غير متصل حاليًا',
      authFailureBannerTitle: 'فشل المصادقة المحاكى مع الراوتر',
    },
    assistant: {
      title: 'المساعد الذكي',
      subtitle: 'مساعد تحليلي محلي يقرأ البيانات المحاكاة للشبكة المحددة دون أي اتصال خارجي.',
      readOnlyNotice: 'يعمل المساعد بنمط محاكاة محلي للقراءة فقط ولا يتصل بأي نموذج ذكاء اصطناعي خارجي أو راوتر فعلي.',
      suggestedTitle: 'أسئلة مقترحة',
      suggestedQuestions: [
        'ما حالة الشبكة الآن؟',
        'هل يوجد ضغط على المعالج؟',
        'ما حالة الذاكرة؟',
        'كم عدد المشتركين المتصلين؟',
        'ما أكثر الأجهزة استهلاكًا للإنترنت؟',
        'هل توجد مشكلات في الاتصال؟',
      ],
      inputPlaceholder: 'اسأل عن حالة الشبكة، المعالج، الذاكرة، المشتركين أو VLANs...',
      sendButton: 'إرسال',
      thinking: 'جاري تحليل البيانات المحاكاة محليًا...',
      emptyChatTitle: 'اسأل المساعد المحلي عن الشبكة المحددة',
      emptyChatDesc: 'تُنشأ الردود محليًا بالاستناد إلى قراءات المحاكاة الحالية للشبكة المحددة.',
      errorBanner: 'تعذر إنشاء الرد المحلي.',
      groundedConnected: 'مستند إلى بيانات محاكاة محلية (متصل)',
      groundedDisconnected: 'مستند إلى حالة محاكاة: غير متصل',
      clearChat: 'مسح المحادثة',
    },
    errors: {
      INVALID_INPUT: 'البيانات المدخلة غير صالحة. يرجى التحقق من الحقول.',
      AUTH_FAILED: 'اسم المستخدم أو كلمة المرور غير صحيحة (محاكاة رفض المصادقة).',
      CONNECTION_REFUSED: 'تم رفض الاتصال بالمنفذ المحدد في المحاكاة.',
      TIMEOUT: 'انتهت مهلة الاتصال المحاكاة بالراوتر.',
      UNREACHABLE: 'تعذر الوصول إلى العنوان المطلوب (محاكاة انقطاع المسار).',
      ROUTER_TRAP: 'أرجع النظام خطأ في الاستعلام المحاكى.',
      PROTOCOL_ERROR: 'استجابة غير متوقعة من طبقة المحاكاة.',
      NOT_FOUND: 'لم يتم العثور على الشبكة المحددة.',
      TELEGRAM_AUTH_FAILED: 'فشل التحقق من جلسة Telegram Mini App.',
      TELEGRAM_INIT_DATA_REQUIRED: 'يتطلب الوصول فتح التطبيق من داخل Telegram Mini App.',
      BACKEND_UNAVAILABLE: 'الخدمة غير متاحة حاليًا.',
      GEMINI_ERROR: 'تعذر تنفيذ الاستجابة التحليلية.',
      GENERIC: 'حدث خطأ غير متوقع أثناء تنفيذ الطلب.',
    },
    notifications: {
      dropTitle: 'انقطع الاتصال بالراوتر (محاكاة)',
      recoveredTitle: 'عاد الاتصال بالراوتر (محاكاة)',
      openNetwork: 'عرض المراقبة',
      dismiss: 'تجاهل',
      alertsEnabledLabel: 'تنبيهات الانقطاع مفعلة',
      alertsMutedLabel: 'تنبيهات الانقطاع متوقفة',
    },
    simulation: {
      badge: 'محاكاة محلية',
      monitoringDisclaimer: 'بيانات محاكاة محلية للمعاينة فقط — لا تمثل قراءات راوتر MikroTik حقيقي.',
      assistantNotice: 'ردود محلية مبنية على قواعد التحليل وبيانات المعاينة المحاكاة — لا يتم استدعاء Gemini أو أي خادم خارجي.',
      assistantGroundedSimulated: 'تحليل محلي مستند إلى بيانات محاكاة',
      autoRefresh: 'تحديث محاكى كل 6 ث',
      restoreSamples: 'استعادة الشبكات الافتراضية',
      restoreSuccess: 'تمت استعادة الشبكات الافتراضية التجريبية بنجاح.',
      addSuccess: 'تمت إضافة الشبكة المحاكاة وحفظها محليًا.',
      editSuccess: 'تم تحديث إعدادات الشبكة المحاكاة.',
      simulateOffline: 'محاكاة الانقطاع',
      simulateOnline: 'استعادة الاتصال',
      statusToggledOffline: 'تم تحويل الشبكة إلى حالة غير متصل لاختبار التنبيهات.',
      statusToggledOnline: 'تمت استعادة حالة الاتصال المحاكاة للشبكة.',
      networksNotice: 'جميع الشبكات والعمليات هنا تعمل محليًا عبر بيانات محاكاة (Mock Data) وتُحفظ في المتصفح للمعاينة.',
    },
  },
  en: {
    appName: 'NetMind AI',
    readOnlyBadge: 'Local UI Preview (Read-Only)',
    nav: {
      networks: 'My Networks',
      monitoring: 'Network Monitoring',
      assistant: 'AI Assistant',
    },
    env: {
      telegramVerified: 'Telegram Verified',
      telegramClient: 'Telegram Mini App',
      devFallback: 'Local Preview Mode (Frontend Only)',
      loadErrorTitle: 'Unable to load local preview data',
      retry: 'Retry',
    },
    common: {
      unavailable: 'Not available',
      disconnected: 'Disconnected',
      connected: 'Connected',
      unknown: 'Not checked',
      loading: 'Loading...',
      refresh: 'Refresh',
      cancel: 'Cancel',
      save: 'Save',
      edit: 'Edit',
      delete: 'Delete',
      confirm: 'Confirm',
      close: 'Close',
      lastChecked: 'Last simulated check',
      selectNetworkFirst: 'Select a network from My Networks first to view simulated monitoring telemetry.',
      goToNetworks: 'Go to My Networks',
      lightMode: 'Light Mode',
      darkMode: 'Dark Mode',
      languageLabel: 'العربية',
      activeNetwork: 'Active Network',
      noActiveNetwork: 'No network selected',
    },
    networks: {
      title: 'My Networks',
      subtitle: 'Manage local simulated MikroTik router profiles to test add, edit, delete, and monitoring flows.',
      emptyTitle: 'No networks added yet',
      emptyDescription: 'Add a simulated router profile or restore the sample networks to explore the monitoring dashboard.',
      addButton: '+ Add New Network',
      openButton: 'Open Monitor',
      editButton: 'Edit',
      deleteButton: 'Delete',
      hostLabel: 'Host',
      portLabel: 'Port',
      userLabel: 'Username',
      identityLabel: 'Router Identity',
      versionLabel: 'RouterOS',
      deleteConfirmTitle: 'Confirm Network Deletion',
      deleteConfirmBody: 'Remove this simulated network from local browser storage? You can restore sample networks anytime.',
      deleteSuccess: 'Network deleted successfully.',
    },
    networkForm: {
      addTitle: 'Add New Network',
      editTitle: 'Edit Network Settings',
      securityNote: 'Changes are stored locally in browser storage for UI preview only. No backend requests or real router connections are made.',
      nameLabel: 'Network Name',
      namePlaceholder: 'e.g., Main Branch Router',
      hostLabel: 'Router IP Address or Hostname',
      hostPlaceholder: 'e.g., 192.168.88.1',
      portLabel: 'Port (default: 8728)',
      usernameLabel: 'Username (Read-Only Recommended)',
      usernamePlaceholder: 'e.g., monitor_ro',
      passwordLabel: 'Password',
      passwordEditHint: 'Leave blank to keep the existing preview value',
      passwordPlaceholder: 'Enter preview API password',
      useTlsLabel: 'Enable TLS encrypted API-SSL option (port 8729)',
      testButton: 'Simulate Connection Test',
      testingButton: 'Simulating Check...',
      saveButton: 'Save Network',
      savingButton: 'Saving...',
      testRequiredHint: 'Run a successful simulated connection test before saving (tip: enter 0.0.0.0 to simulate an unreachable host).',
      testSuccessTitle: 'Simulated Connection Verified',
      testErrorTitle: 'Simulated Connection Failed',
      validation: {
        nameRequired: 'Network name is required.',
        hostInvalid: 'Enter a valid IP address or hostname.',
        portInvalid: 'Port must be an integer between 1 and 65535.',
        usernameRequired: 'Router API username is required.',
        passwordRequired: 'Router API password is required.',
      },
    },
    monitoring: {
      title: 'Network Monitoring',
      subtitle: 'Interactive monitoring dashboard powered by local simulated MikroTik telemetry.',
      autoRefresh: 'Simulated refresh 6s',
      routerInfoTitle: 'Router Information',
      routerName: 'Router Name',
      connectionStatus: 'Connection Status',
      routerOsVersion: 'RouterOS Version',
      boardName: 'Board Model',
      architecture: 'Architecture',
      uptime: 'Uptime',
      cpuUsage: 'CPU Usage',
      ramUsage: 'RAM Usage',
      networkStatsTitle: 'Network Statistics',
      totalSubscribers: 'Total Subscribers',
      activeSubscribers: 'Active Subscribers',
      inactiveSubscribers: 'Inactive Subscribers',
      inactiveUnsupportedNote: 'Not provided by current source',
      throughputCardTitle: 'Current Interface Throughput',
      subscribersTitle: 'Subscribers Table',
      searchSubscribers: 'Search by name, IP, or MAC...',
      filterAll: 'All',
      filterActive: 'Active',
      filterInactive: 'Inactive',
      columns: {
        name: 'Subscriber',
        ip: 'IP Address',
        mac: 'MAC Address',
        duration: 'Duration',
        traffic: 'Traffic Usage',
        status: 'Status',
        source: 'Source',
      },
      noSubscribers: 'No subscriber sessions available for this simulated profile.',
      noSubscribersFiltered: 'No subscribers match the current search or filter.',
      vlansTitle: 'VLAN Monitoring',
      vlanColumns: {
        name: 'Name',
        vlanId: 'VLAN ID',
        interfaceName: 'Parent Interface',
        mtu: 'MTU',
        state: 'State',
      },
      vlanRunning: 'Running',
      vlanStopped: 'Stopped',
      vlanDisabled: 'Disabled',
      noVlans: 'No VLAN interfaces configured in this simulated profile.',
      trafficTitle: 'Traffic Monitoring',
      interfaceSelect: 'Interface',
      currentRx: 'Current Download (RX)',
      currentTx: 'Current Upload (TX)',
      noTrafficHistoryTitle: 'Traffic chart paused while disconnected',
      noTrafficHistoryDesc: 'Restore the simulated router connection to resume plotting live simulated RX/TX samples.',
      samplesCollected: 'Simulated samples recorded',
      disconnectedBannerTitle: 'Simulated router is currently disconnected',
      authFailureBannerTitle: 'Simulated router authentication failed',
    },
    assistant: {
      title: 'AI Assistant',
      subtitle: 'Local rule-based diagnostics grounded in simulated telemetry for the selected network.',
      readOnlyNotice: 'Local read-only simulation. No external AI APIs or live MikroTik routers are contacted.',
      suggestedTitle: 'Suggested Questions',
      suggestedQuestions: [
        'What is the network status right now?',
        'Is there high CPU load?',
        'What is the memory usage status?',
        'How many subscribers are currently connected?',
        'Which devices consume the most bandwidth?',
        'Are there any connection issues reported?',
      ],
      inputPlaceholder: 'Ask about router status, CPU, RAM, subscribers, or VLANs...',
      sendButton: 'Send',
      thinking: 'Analyzing local simulated telemetry...',
      emptyChatTitle: 'Ask the local assistant about your selected network',
      emptyChatDesc: 'Responses are generated locally using the active network simulated telemetry snapshot.',
      errorBanner: 'Failed to generate local assistant response.',
      groundedConnected: 'Grounded in local simulated telemetry',
      groundedDisconnected: 'Grounded in simulated state: Disconnected',
      clearChat: 'Clear Chat',
    },
    errors: {
      INVALID_INPUT: 'Invalid network input. Please verify all fields.',
      AUTH_FAILED: 'Invalid username or password (simulated authentication failure).',
      CONNECTION_REFUSED: 'Simulated connection refused on the selected port.',
      TIMEOUT: 'Simulated router connection timed out.',
      UNREACHABLE: 'Unable to reach the requested host (simulated unreachable error).',
      ROUTER_TRAP: 'Simulated query returned an execution error.',
      PROTOCOL_ERROR: 'Unexpected response from local simulation layer.',
      NOT_FOUND: 'The requested network was not found.',
      TELEGRAM_AUTH_FAILED: 'Telegram Mini App session verification failed.',
      TELEGRAM_INIT_DATA_REQUIRED: 'Open this app inside Telegram Mini App.',
      BACKEND_UNAVAILABLE: 'Service is currently unavailable.',
      GEMINI_ERROR: 'Diagnostic response failed.',
      GENERIC: 'An unexpected error occurred.',
    },
    notifications: {
      dropTitle: 'Simulated Connection Dropped',
      recoveredTitle: 'Simulated Connection Restored',
      openNetwork: 'Open Monitor',
      dismiss: 'Dismiss',
      alertsEnabledLabel: 'Drop Alerts On',
      alertsMutedLabel: 'Drop Alerts Paused',
    },
    simulation: {
      badge: 'SIMULATED',
      monitoringDisclaimer: 'Local simulated telemetry for frontend preview — not connected to a real MikroTik router.',
      assistantNotice: 'Local simulated assistant responses grounded in mock network snapshots — no Gemini or backend API calls.',
      assistantGroundedSimulated: 'Local analysis grounded in simulated data',
      autoRefresh: 'Simulated live 6s',
      restoreSamples: 'Restore Sample Networks',
      restoreSuccess: 'Sample networks restored to local storage.',
      addSuccess: 'Simulated network added and saved locally.',
      editSuccess: 'Simulated network settings updated.',
      simulateOffline: 'Simulate Offline',
      simulateOnline: 'Restore Online',
      statusToggledOffline: 'Network switched to simulated offline state for alert testing.',
      statusToggledOnline: 'Network restored to simulated online state.',
      networksNotice: 'All networks and telemetry operate locally with simulated mock data persisted in browser storage.',
    },
  },
};
