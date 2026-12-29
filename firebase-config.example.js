/* Налаштування Firebase: один файл на весь сайт, щоб на пристроях вводити лише пошту й пароль.

   Найпростіше: встав блок firebaseConfig один раз у застосунку («Увійти»), натисни «Завантажити firebase-config.js»
   і поклади отриманий файл у репозиторій поруч з index.html.

   Або вручну: скопіюй цей файл як firebase-config.js і впиши значення з консолі Firebase замість null, наприклад:

   window.JOURNAL_FIREBASE = {
     apiKey: "AIza...",
     authDomain: "мій-проєкт.firebaseapp.com",
     projectId: "мій-проєкт",
     appId: "1:1234567890:web:abcdef"
   };

   Повна інструкція: README.md, розділ 3. Поки тут null, журнал працює лише на пристрої, без входу. */
window.JOURNAL_FIREBASE = null;
