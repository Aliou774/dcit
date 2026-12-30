import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { activerPliage } from './app/core/pliage';

bootstrapApplication(App, appConfig)
  .then(() => activerPliage(document.body))
  .catch((err) => console.error(err));
