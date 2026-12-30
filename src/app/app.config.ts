import { ApplicationConfig, EnvironmentProviders, LOCALE_ID, Provider, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { AuditService } from './core/audit.service';
import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideFirebaseApp, initializeApp } from '@angular/fire/app';
import { provideAuth, getAuth } from '@angular/fire/auth';
import { provideFirestore, getFirestore } from '@angular/fire/firestore';
import { provideStorage, getStorage } from '@angular/fire/storage';

import { routes } from './app.routes';
import { environment, firebaseConfigured } from '../environments/environment';

registerLocaleData(localeFr);

const firebaseProviders: (Provider | EnvironmentProviders)[] = firebaseConfigured
  ? [
      provideFirebaseApp(() => initializeApp(environment.firebase)),
      provideAuth(() => getAuth()),
      provideFirestore(() => getFirestore()),
      provideStorage(() => getStorage()),
    ]
  : [];

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: LOCALE_ID, useValue: 'fr' },
    provideRouter(routes, withComponentInputBinding()),
    ...firebaseProviders,
    provideAppInitializer(() => { inject(AuditService); }),
  ],
};
