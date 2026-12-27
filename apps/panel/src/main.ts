import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { CONNECTION } from './app/connection/connection';
import { DirectConnection } from './app/connection/direct';

void bootstrapApplication(App, { providers: [{ provide: CONNECTION, useFactory: () => new DirectConnection() }] });
