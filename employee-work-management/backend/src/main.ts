import 'dotenv/config';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { loadAppConfig } from './config/env.config';

async function bootstrap(): Promise<void> {
  const config = loadAppConfig();
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.create(AppModule);

  app.use(helmet());
  app.enableCors({
    origin: config.corsOrigin.split(',').map((o) => o.trim()),
    credentials: true
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true
    })
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Employee Work Management System API')
    .setDescription(
      'Enterprise Workforce Management Platform API — OTP Auth, Strict Backend RBAC, Audit Logs, and Multi-Branch Ready Architecture'
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(config.port);
  logger.log(`Backend API listening on http://localhost:${config.port}`);
  logger.log(`Swagger OpenAPI docs available at http://localhost:${config.port}/api/docs`);
}

void bootstrap();
