"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const config_1 = require("./config");
const errorHandler_1 = require("./middleware/errorHandler");
const auth_1 = require("./middleware/auth");
const gemini_1 = require("./services/gemini");
const notifications_1 = require("./services/notifications");
const tickets_1 = __importDefault(require("./routes/tickets"));
const auth_2 = __importDefault(require("./routes/auth"));
const users_1 = __importDefault(require("./routes/users"));
const departments_1 = __importDefault(require("./routes/departments"));
const categories_1 = __importDefault(require("./routes/categories"));
const media_1 = __importDefault(require("./routes/media"));
const notifications_2 = __importDefault(require("./routes/notifications"));
const dashboard_1 = __importDefault(require("./routes/dashboard"));
const sla_1 = __importDefault(require("./routes/sla"));
const queues_1 = require("./lib/queues");
const env = (0, config_1.getEnv)();
const app = (0, express_1.default)();
app.use((0, helmet_1.default)({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
}));
app.use((0, cors_1.default)({
    origin: env.FRONTEND_URL,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express_1.default.json({ limit: '10mb' }));
app.use(express_1.default.urlencoded({ extended: true, limit: '10mb' }));
const limiter = (0, express_rate_limit_1.default)({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX_REQUESTS,
    message: { error: 'Too many requests, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
});
app.use('/api', limiter);
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});
app.use(`${env.API_PREFIX}/auth`, auth_2.default);
app.use(`${env.API_PREFIX}/tickets`, auth_1.authenticate, tickets_1.default);
app.use(`${env.API_PREFIX}/users`, auth_1.authenticate, users_1.default);
app.use(`${env.API_PREFIX}/departments`, auth_1.authenticate, departments_1.default);
app.use(`${env.API_PREFIX}/categories`, auth_1.authenticate, categories_1.default);
app.use(`${env.API_PREFIX}/media`, auth_1.authenticate, media_1.default);
app.use(`${env.API_PREFIX}/notifications`, auth_1.authenticate, notifications_2.default);
app.use(`${env.API_PREFIX}/dashboard`, auth_1.authenticate, dashboard_1.default);
app.use(`${env.API_PREFIX}/sla`, auth_1.authenticate, sla_1.default);
app.use(errorHandler_1.notFoundHandler);
app.use(errorHandler_1.errorHandler);
async function startServer() {
    try {
        (0, gemini_1.initializeGemini)();
        (0, notifications_1.initializeNotifications)();
        const server = app.listen(env.PORT, () => {
            console.log(`API server running on port ${env.PORT}`);
            console.log(`Environment: ${env.NODE_ENV}`);
        });
        const shutdown = async () => {
            console.log('Shutting down...');
            server.close();
            await (0, queues_1.closeQueues)();
            process.exit(0);
        };
        process.on('SIGTERM', shutdown);
        process.on('SIGINT', shutdown);
    }
    catch (error) {
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}
startServer();
exports.default = app;
//# sourceMappingURL=index.js.map