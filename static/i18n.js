/**
 * Dictionnaire multilingue complet (FR / EN / AR) pour KCl Process Studio (G02).
 */
window.I18N = (function () {
  let currentLang = "fr";

  const DICT = {
    fr: {
      brand_title: "KCl Process Studio · Séparation Sélective (G02)",
      brand_sub: "Évaporation Triple Effet & Cristallisation Fractionnée · DWSIM + Pitzer + Jumeau 3D",
      nav_home: "Accueil",
      nav_plant3d: "Usine 3D Réaliste",
      nav_dwsim: "Simulateur DWSIM",
      nav_dashboard: "Dashboard Dynamique",
      nav_solubility: "Solubilité",
      btn_unitops: "Opérations Unitaires 3D",
      btn_ursina: "Ursina / Jumeau 3D + PHREEQC",

      hero_pill: "Plateforme Industrielle · Génie des Procédés FST S6 · Procédé G02",
      hero_title_1: "Simulation Industrielle & Jumeau 3D de ",
      hero_title_span: "Cristallisation Sélective du KCl",
      hero_summary: "Application complète d'ingénierie des procédés pour la séparation sélective du chlorure de potassium (KCl) à partir de saumures multisalines (NaCl–KCl–MgCl₂–H₂O). Elle combine un simulateur complet type DWSIM, un moteur thermodynamique Pitzer / Extended UNIQUAC / PHREEQC, des diagrammes de solubilité dynamiques et une usine 3D photoréaliste interactive.",
      hero_cta_3d: "Explorer l'Usine 3D Réaliste",
      hero_cta_dwsim: "Ouvrir le Logiciel DWSIM",
      hero_cta_dash: "Dashboard & KPIs Temps Réel",
      hero_tele_title: "État Temps Réel de l'Usine (G02)",
      hero_tele_sub: "Solveur séquentiel modulaire convergé",

      role_kicker: "Architecture & Rôle de l'Application",
      role_title: "Une plateforme intégrée du Flowsheet thermodynamique à l'Usine 3D",
      role_c1_t: "Évaporation Triple Effet",
      role_c1_d: "Modélisation thermique et hydraulique EV-103 → EV-102 → EV-101 avec précipitation sélective de l'halite (NaCl) à chaud et économie de vapeur optimisée.",
      role_c2_t: "Cristallisation Fractionnée",
      role_c2_d: "Refroidissement sous vide en 3 étages (CR-201 → CR-202 → CR-203) pour cristalliser la sylvite (KCl) de haute pureté sans co-précipitation de carnallite.",
      role_c3_t: "Logiciel DWSIM Intégré",
      role_c3_d: "Environnement identique à DWSIM : barre de menus, palette glisser-déposer, ports, tables des courants, réactions, étude de sensibilité et optimiseur.",
      role_c4_t: "Usine 3D WebGL PBR",
      role_c4_d: "Jumeau numérique industriel 3D temps réel avec colonnes à voyants, pompes centrifuges, passerelles jaunes, convoyeurs, salle de contrôle vitrée et flux animés.",

      srv_kicker: "Catalogue Fonctionnel",
      srv_title: "Tableau des Services Offerts par l'Application",
      srv_col_service: "Service",
      srv_col_module: "Module / Outil",
      srv_col_desc: "Description Technique & Fonctions",
      srv_col_models: "Moteurs & Données",
      srv_col_action: "Accès",
      srv_open: "Ouvrir →",

      srv_1_name: "Jumeau Numérique Usine 3D Réaliste",
      srv_1_mod: "Three.js PBR + Raycasting",
      srv_1_desc: "Visualisation industrielle grandeur nature : colonnes EV/CR détaillées (brides, hublots, agitateurs), pompes avec moteurs et carters, sécheur rotatif, racks & salle SCADA.",
      srv_1_mod2: "WebGL 2.0 · OrbitControls · Ursina",
      srv_2_name: "Simulateur Procédé Type DWSIM",
      srv_2_mod: "DWSIM Workspace (MDI)",
      srv_2_desc: "Même ergonomie et fonctionnalités que le logiciel DWSIM : PFD glisser-déposer, connexions, Master Table, gestionnaire composés/réactions, Sensibilité & Optimiseur.",
      srv_2_mod2: "Wegstein · Nested Loops · PHREEQC",
      srv_3_name: "Grand Dashboard Dynamique",
      srv_3_mod: "Temps Réel & Bilans",
      srv_3_desc: "Pilotage interactif des débits S1, températures, puissance chaudière et purge SPL-101 avec 8 KPIs, 4 graphiques dynamiques, alertes carnallite et export CSV.",
      srv_3_mod2: "24 Courants · Bilan Matière/Énergie",
      srv_4_name: "Courbes & Diagrammes de Solubilité",
      srv_4_mod: "Système Quaternaire",
      srv_4_desc: "Tracé binaire S(T), isothermes ternaires 25–100°C et effet de relargage MgCl₂ avec superposition en direct de la trajectoire du procédé.",
      srv_4_mod2: "Pitzer · Extended UNIQUAC",
      srv_5_name: "Encyclopédie Opérations Unitaires 3D",
      srv_5_mod: "22 Équipements DWSIM",
      srv_5_desc: "Étude pédagogique et industrielle de 22 opérations unitaires (évaporateurs, pompes, vannes, cyclones, colonnes MESH) avec équations et modèles 3D animés.",
      srv_5_mod2: "Modèles 3D PBR + Bilans DWSIM",
      srv_6_name: "Base de Données SQLite & Support",
      srv_6_mod: "process_db.sqlite",
      srv_6_desc: "Édition persistante des composés, réactions d'équilibre (log K, ΔHr°), sauvegarde de scénarios et gestion des réclamations utilisateurs.",
      srv_6_mod2: "SQLite 3 · API REST JSON",

      comp_kicker: "Support & Amélioration Continue",
      comp_title: "Barre de Réclamation & Retour Utilisateur",
      comp_sub: "Signalez une anomalie thermodynamique, un bug d'interface ou proposez une amélioration. Chaque réclamation est enregistrée dans la base SQLite avec un numéro de ticket.",
      comp_name: "Nom complet *",
      comp_email: "Adresse Email *",
      comp_org: "Établissement / Entreprise",
      comp_module: "Module concerné",
      comp_priority: "Priorité",
      comp_subject: "Objet de la réclamation *",
      comp_msg: "Description détaillée *",
      comp_submit: "Envoyer la Réclamation",
      comp_list_title: "Tickets & Réclamations Récents",

      faq_kicker: "Documentation Rapide",
      faq_title: "Détails Techniques & Guide d'Utilisation",
      faq_1_q: "Comment fonctionne la sélectivité NaCl / KCl ?",
      faq_1_a: "La solubilité du NaCl varie très peu avec la température (~36 à 39 g/100g H₂O), il précipite donc par évaporation à 80–100°C (EV-102/101). À l'inverse, la solubilité du KCl chute fortement au refroidissement (56 → 35 g/100g H₂O), permettant sa cristallisation pure dans CR-201..203.",
      faq_2_q: "Pourquoi contrôler la purge SPL-101 (S15) ?",
      faq_2_a: "Le MgCl₂ s'accumule dans la boucle de recyclage S16. S'il dépasse 10–12 % massique dans S14, la carnallite (KCl·MgCl₂·6H₂O) précipite et contamine le produit KCl. La purge S15 régule ce seuil.",
      faq_3_q: "Comment utiliser le simulateur DWSIM intégré ?",
      faq_3_a: "Dans l'onglet Simulateur DWSIM, utilisez la barre de menus (Fichier, Insérer, Outils, Solveur), glissez des blocs depuis la palette de gauche vers le PFD, ou lancez une Étude de Sensibilité et l'Optimiseur.",
    },
    en: {
      brand_title: "KCl Process Studio · Selective Separation (G02)",
      brand_sub: "Triple-Effect Evaporation & Fractional Crystallization · DWSIM + Pitzer + 3D Twin",
      nav_home: "Home",
      nav_plant3d: "Realistic 3D Plant",
      nav_dwsim: "DWSIM Simulator",
      nav_dashboard: "Live Dashboard",
      nav_solubility: "Solubility",
      btn_unitops: "3D Unit Operations",
      btn_ursina: "Ursina / 3D Twin + PHREEQC",

      hero_pill: "Industrial Platform · Chemical Engineering FST S6 · G02 Process",
      hero_title_1: "Industrial Simulation & 3D Digital Twin of ",
      hero_title_span: "Selective KCl Crystallization",
      hero_summary: "Complete process engineering platform for selective potassium chloride (KCl) recovery from multisaline brines (NaCl–KCl–MgCl₂–H₂O). Combines a full DWSIM-style simulator, Pitzer / Extended UNIQUAC / PHREEQC thermodynamics, dynamic solubility diagrams, and a photorealistic interactive 3D industrial plant.",
      hero_cta_3d: "Explore Realistic 3D Plant",
      hero_cta_dwsim: "Open DWSIM Software",
      hero_cta_dash: "Live Dashboard & KPIs",
      hero_tele_title: "Real-Time Plant Telemetry (G02)",
      hero_tele_sub: "Converged sequential-modular solver",

      role_kicker: "Platform Role & Architecture",
      role_title: "Integrated Engineering from Thermodynamic Flowsheet to 3D Industrial Plant",
      role_c1_t: "Triple-Effect Evaporation",
      role_c1_d: "Thermal & hydraulic modeling of EV-103 → EV-102 → EV-101 with selective hot Halite (NaCl) precipitation and optimized steam economy.",
      role_c2_t: "Fractional Crystallization",
      role_c2_d: "3-stage vacuum cooling (CR-201 → CR-202 → CR-203) to crystallize high-purity Sylvite (KCl) while preventing Carnallite formation.",
      role_c3_t: "Embedded DWSIM Software",
      role_c3_d: "Authentic DWSIM workflow: menu bar, drag-and-drop object palette, ports, Master Stream Table, reactions, Sensitivity Study, and Optimizer.",
      role_c4_t: "WebGL PBR 3D Plant",
      role_c4_d: "Real-time industrial 3D twin with sight-glass columns, centrifugal pumps with motors, yellow safety catwalks, conveyors, control room, and animated flows.",

      srv_kicker: "Functional Catalog",
      srv_title: "Services Offered by This Application",
      srv_col_service: "Service",
      srv_col_module: "Module / Tool",
      srv_col_desc: "Technical Description & Capabilities",
      srv_col_models: "Engines & Data",
      srv_col_action: "Access",
      srv_open: "Open →",

      srv_1_name: "Realistic 3D Industrial Plant Twin",
      srv_1_mod: "Three.js PBR + Raycasting",
      srv_1_desc: "Full-scale 3D industrial hall: detailed EV/CR columns (flanges, sight glasses, impellers), motor-coupled pumps, rotary dryer, storage racks & glass SCADA room.",
      srv_1_mod2: "WebGL 2.0 · OrbitControls · Ursina",
      srv_2_name: "DWSIM Process Simulator",
      srv_2_mod: "DWSIM Workspace (MDI)",
      srv_2_desc: "Desktop DWSIM experience: drag-and-drop PFD, port wiring, Master Property Table, Compounds & Reactions manager, Sensitivity Study & Optimizer.",
      srv_2_mod2: "Wegstein · Nested Loops · PHREEQC",
      srv_3_name: "Dynamic Process Dashboard",
      srv_3_mod: "Real-Time Balances",
      srv_3_desc: "Interactive control of S1 feed, temperatures, boiler duty & SPL-101 purge with 8 live KPIs, 4 dynamic charts, carnallite alerts & CSV export.",
      srv_3_mod2: "24 Streams · Mass & Energy Balance",
      srv_4_name: "Solubility Curves & Diagrams",
      srv_4_mod: "Quaternary Electrolyte System",
      srv_4_desc: "Binary S(T) curves, ternary isotherms (25–100°C), and MgCl₂ salting-out chart with live process trajectory overlay.",
      srv_4_mod2: "Pitzer · Extended UNIQUAC",
      srv_5_name: "3D Unit Operations Encyclopedia",
      srv_5_mod: "22 DWSIM Unit Ops",
      srv_5_desc: "Engineering study of 22 DWSIM unit operations (evaporators, pumps, valves, cyclones, MESH columns) with governing equations and 3D PBR animations.",
      srv_5_mod2: "3D PBR Models + DWSIM Specs",
      srv_6_name: "SQLite Database & User Support",
      srv_6_mod: "process_db.sqlite",
      srv_6_desc: "Persistent editing of compounds, equilibrium reactions (log K, ΔHr°), scenario management, and user complaint ticketing.",
      srv_6_mod2: "SQLite 3 · REST JSON API",

      comp_kicker: "Support & Continuous Improvement",
      comp_title: "User Complaint & Feedback Bar",
      comp_sub: "Report a thermodynamic discrepancy, UI issue, or feature request. Every submission is stored in SQLite with a tracked ticket number.",
      comp_name: "Full Name *",
      comp_email: "Email Address *",
      comp_org: "Organization / University",
      comp_module: "Related Module",
      comp_priority: "Priority",
      comp_subject: "Subject *",
      comp_msg: "Detailed Description *",
      comp_submit: "Submit Complaint",
      comp_list_title: "Recent Tickets & Complaints",

      faq_kicker: "Quick Documentation",
      faq_title: "Technical Details & User Guide",
      faq_1_q: "How does NaCl / KCl selectivity work?",
      faq_1_a: "NaCl solubility barely changes with temperature (~36 to 39 g/100g H₂O), so it precipitates during hot evaporation (EV-102/101). Conversely, KCl solubility drops sharply upon cooling (56 → 35 g/100g H₂O), crystallizing selectively in CR-201..203.",
      faq_2_q: "Why control the SPL-101 purge (S15)?",
      faq_2_a: "MgCl₂ accumulates in recycle loop S16. Above 10–12 wt% in mother liquor S14, unwanted Carnallite (KCl·MgCl₂·6H₂O) precipitates and lowers KCl purity. Purge S15 keeps MgCl₂ below the threshold.",
      faq_3_q: "How do I use the embedded DWSIM simulator?",
      faq_3_a: "Open the DWSIM Simulator tab, use the top menu bar (File, Insert, Tools, Solver), drag blocks from the left Object Palette onto the PFD, or run Sensitivity Analysis & Optimizer tools.",
    },
    ar: {
      brand_title: "استوديو KCl · الفصل الانتقائي لكلوريد البوتاسيوم (G02)",
      brand_sub: "التبخير ثلاثي المراحل والتبلور الجزئي · DWSIM + Pitzer + التوأم الرقمي 3D",
      nav_home: "الرئيسية",
      nav_plant3d: "المصنع ثلاثي الأبعاد",
      nav_dwsim: "محاكي DWSIM",
      nav_dashboard: "لوحة التحكم",
      nav_solubility: "منحنيات الذوبانية",
      btn_unitops: "الوحدات الصناعية 3D",
      btn_ursina: "Ursina / 3D + PHREEQC",

      hero_pill: "منصة صناعية · هندسة الطرائق FST S6 · مسار G02",
      hero_title_1: "المحاكاة الصناعية والتوأم الرقمي لـ ",
      hero_title_span: "التبلور الانتقائي لـ KCl",
      hero_summary: "تطبيق متكامل لهندسة العمليات الكيميائية لفصل كلوريد البوتاسيوم (KCl) انتقائياً من المحاليل الملحية متعددة الأملاح (NaCl–KCl–MgCl₂–H₂O). يجمع بين محاكي DWSIM متكامل، محرك Pitzer / PHREEQC، منحنيات الذوبانية، ومصنع صناعي ثلاثي الأبعاد واقعي.",
      hero_cta_3d: "استكشاف المصنع ثلاثي الأبعاد",
      hero_cta_dwsim: "فتح برنامج DWSIM",
      hero_cta_dash: "لوحة المؤشرات الحية",
      hero_tele_title: "الحالة المباشرة للمصنع (G02)",
      hero_tele_sub: "حل متقارب لمسار العمليات",

      role_kicker: "دور التطبيق وبنيته",
      role_title: "منصة هندسية متكاملة من مخطط العمليات إلى المصنع ثلاثي الأبعاد",
      role_c1_t: "التبخير ثلاثي المراحل",
      role_c1_d: "نمذجة حرارية وهيدروليكية للمبخرات EV-103 → EV-102 → EV-101 مع ترسيب انتقائي لملح الطعام (NaCl).",
      role_c2_t: "التبلور الجزئي بالتبريد",
      role_c2_d: "تبريد تحت الفراغ في 3 مراحل (CR-201 → CR-202 → CR-203) لإنتاج بلورات KCl عالية النقاء دون الكارناليت.",
      role_c3_t: "برنامج DWSIM مدمج",
      role_c3_d: "نفس واجهة ووظائف DWSIM: شريط القوائم، سحب وإفلات المعدات، الجداول، التفاعلات، دراسة الحساسية والمحسن.",
      role_c4_t: "مصنع 3D واقعي",
      role_c4_d: "توأم رقمي ثلاثي الأبعاد يحتوي على أعمدة مزودة بنوافذ زجاجية، مضخات بمحركات، ممرات أمان صفراء، وغرفة تحكم.",

      srv_kicker: "الخدمات المتوفرة",
      srv_title: "جدول الخدمات المقدمة من التطبيق",
      srv_col_service: "الخدمة",
      srv_col_module: "الوحدة",
      srv_col_desc: "الوصف التقني والوظائف",
      srv_col_models: "المحركات والبيانات",
      srv_col_action: "الدخول",
      srv_open: "فتح ←",

      srv_1_name: "التوأم الرقمي للمصنع ثلاثي الأبعاد",
      srv_1_mod: "Three.js PBR",
      srv_1_desc: "مجسم صناعي واقعي يضم أعمدة التبخير والتبلور، المضخات، المبادلات الحرارية، المجفف الدوار، غرفة المراقبة وتدفق السوائل.",
      srv_1_mod2: "WebGL 2.0 · Ursina",
      srv_2_name: "محاكي العمليات DWSIM",
      srv_2_mod: "DWSIM MDI",
      srv_2_desc: "بيئة مطابقة لبرنامج DWSIM: مخطط PFD تفاعلي، جداول التدفقات، إدارة المركبات والتفاعلات، تحليل الحساسية والمحسن.",
      srv_2_mod2: "Wegstein · PHREEQC",
      srv_3_name: "لوحة القيادة الديناميكية",
      srv_3_mod: "المؤشرات الحية",
      srv_3_desc: "تعديل فوري للمدخلات مع 8 مؤشرات أداء، 4 رسوم بيانية، تنبيهات الكارناليت وتصدير CSV.",
      srv_3_mod2: "24 تياراً · توازن المادة والطاقة",
      srv_4_name: "منحنيات ومخططات الذوبانية",
      srv_4_mod: "النظام الرباعي",
      srv_4_desc: "منحنيات ثنائية وثلاثية متساوية الحرارة وتأثير MgCl₂ مع إسقاط مسار العملية الحقيقي.",
      srv_4_mod2: "Pitzer · Extended UNIQUAC",
      srv_5_name: "موسوعة الوحدات الصناعية 3D",
      srv_5_mod: "22 وحدة DWSIM",
      srv_5_desc: "شرح فيزيائي ومعادلات ومجسمات ثلاثية الأبعاد متحركة لـ 22 عملية وحدوية.",
      srv_5_mod2: "نماذج 3D + مواصفات DWSIM",
      srv_6_name: "قاعدة البيانات والشكاوى",
      srv_6_mod: "SQLite",
      srv_6_desc: "حفظ وتعديل المركبات والتفاعلات والسيناريوهات وتسجيل شكاوى المستخدمين.",
      srv_6_mod2: "SQLite 3 · REST API",

      comp_kicker: "الدعم الفني وخدمة المستخدم",
      comp_title: "شريط الشكاوى وملاحظات المستخدمين",
      comp_sub: "أرسل أي شكوى أو ملاحظة تقنية مع معلوماتك، وسيتم حفظها برقم تذكرة في قاعدة البيانات.",
      comp_name: "الاسم الكامل *",
      comp_email: "البريد الإلكتروني *",
      comp_org: "المؤسسة / الكلية",
      comp_module: "الوحدة المعنية",
      comp_priority: "الأولوية",
      comp_subject: "الموضوع *",
      comp_msg: "تفاصيل الشكوى *",
      comp_submit: "إرسال الشكوى",
      comp_list_title: "أحدث التذاكر والشكاوى",

      faq_kicker: "دليل سريع",
      faq_title: "تفاصيل تقنية ودليل الاستخدام",
      faq_1_q: "كيف يتم الفصل الانتقائي بين NaCl و KCl؟",
      faq_1_a: "ذوبانية NaCl تتغير قليلاً مع الحرارة فيترسب أثناء التبخير الساخن، بينما تنخفض ذوبانية KCl بشدة عند التبريد فيتبلور في CR-201..203.",
      faq_2_q: "ما دور صمام التصريف SPL-101؟",
      faq_2_a: "يمنع تراكم MgCl₂ فوق 10% لتجنب ترسب ملح الكارناليت غير المرغوب فيه.",
      faq_3_q: "كيف أستخدم محاكي DWSIM؟",
      faq_3_a: "انتقل إلى تبويب محاكي DWSIM واستخدم شريط القوائم أو اسحب المعدات من اللوحة اليسرى إلى المخطط.",
    },
  };

  function setLang(lang) {
    if (!DICT[lang]) return;
    currentLang = lang;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";

    document.querySelectorAll(".lang-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.lang === lang);
    });

    const pack = DICT[lang];
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.dataset.i18n;
      if (pack[key] !== undefined) el.textContent = pack[key];
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.dataset.i18nPlaceholder;
      if (pack[key] !== undefined) el.placeholder = pack[key];
    });
  }

  function t(key) {
    return (DICT[currentLang] && DICT[currentLang][key]) || DICT.fr[key] || key;
  }

  function getLang() {
    return currentLang;
  }

  return { setLang, t, getLang };
})();
