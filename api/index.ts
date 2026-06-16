import { Handler } from '@vercel/node';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import * as express from 'express';

let app: any;

async function initializeApp() {
  if (!app) {
    const nestApp = await NestFactory.create(AppModule);
    app = nestApp.getHttpAdapter().getInstance();
  }
  return app;
}

export const handler: Handler = async (req, res) => {
  const expressApp = await initializeApp();
  return expressApp(req, res);
};
