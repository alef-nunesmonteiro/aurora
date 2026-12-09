import type { MiddlewareConsumer, NestModule } from "@nestjs/common";
import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ZodSerializerInterceptor } from "nestjs-zod";

import { RateLimitGuard } from "./common/guards/rate-limit.guard.js";
import { ErrorCaptureFilter } from "./common/logging/error-capture.filter.js";
import { RequestLoggingMiddleware } from "./common/logging/request-logging.middleware.js";
import { createRateLimiter, RATE_LIMITER } from "./common/rate-limiter.js";
import { TabIdMiddleware } from "./common/realtime.js";
import { RequestCacheMiddleware } from "./common/request-cache.middleware.js";
import { HealthController } from "./health.controller.js";
import { AssistantModule } from "./modules/assistant/assistant.module.js";
import { AttachmentModule } from "./modules/attachment/attachment.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { BillingModule } from "./modules/billing/billing.module.js";
import { BoardLabelModule } from "./modules/board-label/board-label.module.js";
import { BoardMemberModule } from "./modules/board-member/board-member.module.js";
import { BoardModule } from "./modules/board/board.module.js";
import { CardModule } from "./modules/card/card.module.js";
import { ChecklistModule } from "./modules/checklist/checklist.module.js";
import { FeedbackModule } from "./modules/feedback/feedback.module.js";
import { HardcoreModule } from "./modules/hardcore/hardcore.module.js";
import { ImportModule } from "./modules/import/import.module.js";
import { IntegrationModule } from "./modules/integration/integration.module.js";
import { LabelModule } from "./modules/label/label.module.js";
import { ListModule } from "./modules/list/list.module.js";
import { McpModule } from "./modules/mcp/mcp.module.js";
import { MemberModule } from "./modules/member/member.module.js";
import { PermissionModule } from "./modules/permission/permission.module.js";
import { PlannerModule } from "./modules/planner/planner.module.js";
import { RealtimeModule } from "./modules/realtime/realtime.module.js";
import { ReviewModule } from "./modules/review/review.module.js";
import { SessionModule } from "./modules/session/session.module.js";
import { StatsModule } from "./modules/stats/stats.module.js";
import { UserModule } from "./modules/user/user.module.js";
import { WebhookModule } from "./modules/webhook/webhook.module.js";
import { WeekModule } from "./modules/week/week.module.js";
import { WorkspaceModule } from "./modules/workspace/workspace.module.js";

@Module({
  imports: [
    AssistantModule,
    AttachmentModule,
    AuthModule,
    BoardModule,
    BoardMemberModule,
    CardModule,
    ChecklistModule,
    FeedbackModule,
    HardcoreModule,
    ImportModule,
    IntegrationModule,
    BoardLabelModule,
    LabelModule,
    ListModule,
    McpModule,
    MemberModule,
    PermissionModule,
    RealtimeModule,
    SessionModule,
    StatsModule,
    UserModule,
    WebhookModule,
    PlannerModule,
    ReviewModule,
    WeekModule,
    WorkspaceModule,
    ...(process.env.NEXT_PUBLIC_KAN_ENV === "cloud" ? [BillingModule] : []),
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: ErrorCaptureFilter },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
    { provide: RATE_LIMITER, useFactory: createRateLimiter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestLoggingMiddleware, TabIdMiddleware, RequestCacheMiddleware)
      .forRoutes("*path");
  }
}
