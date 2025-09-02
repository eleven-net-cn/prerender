# 预渲染系统

这个目录包含了项目的预渲染相关脚本和配置。

## 文件结构

```
prerender/
├── README.md              # 说明文档
├── prerender.mjs          # 主预渲染脚本
└── prerender.config.mjs   # 预渲染配置文件
```

## 功能特性

### ✅ 容错机制

- **失败时不写 HTML 文件**：当预渲染失败时，不会生成错误的 HTML 文件，确保用户能正常走 CSR 链路
- **详细的错误报告**：显示成功和失败的页面数量，便于排查问题
- **优雅的错误处理**：即使某个页面失败，其他页面仍能正常预渲染

### ⏱️ 超时时间优化

- **默认超时时间**：60 秒
- **页面级配置**：每个路由可以单独配置超时时间
- **灵活的超时策略**：支持不同复杂度的页面使用不同的超时时间

### 📁 正确的文件路径结构

- **目录结构**：预渲染输出 `dist/xxx/xxx/index.html`
- **路由匹配**：确保用户在真实浏览器访问时能优先访问到预渲染的 HTML 文件
- **SEO 友好**：符合搜索引擎优化的最佳实践

### ⚙️ 配置化支持

- **API Mock 配置**：每个路由可以配置自己的 API mock 数据
- **内容选择器配置**：可以配置多个选择器来判断页面内容是否加载完成
- **环境区分**：自动根据开发/生产环境使用不同的 API 配置
- **扩展性**：未来添加新路由只需在配置文件中添加即可

## 使用方法

### 开发环境预渲染

```bash
npm run prerender
```

### 生产环境预渲染

```bash
npm run prerender --prod
```

### 构建时自动预渲染

```bash
# 开发环境构建 + 预渲染
npm run build:dev

# 生产环境构建 + 预渲染
npm run build:prod
```

## Jenkins 部署配置

### Playwright Chromium 安装

在 Jenkins 等 CI/CD 环境中部署时，需要先安装 Playwright 的 Chromium 浏览器：

```bash
# 安装 Playwright Chromium 浏览器及其依赖
npx playwright install --with-deps chromium
```

### 部署步骤

1. **安装依赖**：

   ```bash
   npm install
   ```

2. **安装 Playwright Chromium**：

   ```bash
   npx playwright install --with-deps chromium
   ```

3. **构建项目**：

   ```bash
   # 测试环境
   npm run build:dev

   # 生产环境
   npm run build:prod
   ```

### HTTPS 服务器支持

预渲染系统使用 HTTPS 服务器以避免混合内容问题：

- **统一协议**：测试环境和生产环境都使用 HTTPS
- **自动证书生成**：首次运行时会自动生成自签名证书
- **OpenSSL 依赖**：需要系统安装 OpenSSL 来生成证书
- **证书文件**：生成的证书文件保存在 `prerender/` 目录下
  - `localhost.crt` - 证书文件
  - `localhost.key` - 私钥文件
- **SSL 验证**：Playwright 已配置忽略自签名证书验证错误

如果无法生成证书，系统会自动降级为 HTTP 服务器。

### 注意事项

- 确保 Jenkins 服务器有足够的磁盘空间安装 Chromium
- 如果遇到权限问题，可能需要使用 `sudo` 运行安装命令
- 建议在 Docker 容器中预先安装 Playwright 依赖，以加快部署速度
- 确保系统安装了 OpenSSL 以支持 HTTPS 证书生成

## 配置说明

### 路径配置说明

- **path**: 路由路径，不包含查询参数
- **queryParams**: 查询参数字符串，会在预渲染时添加到 URL 中
- **输出路径**: 自动移除查询参数，确保文件名正确

## 环境配置

### 测试环境

- **API Base URL**: `https://qa-xx.xxx.com`
- **静态资源路径**: `/web/`

### 生产环境

- **API Base URL**: `https://xx.xxx.com`
- **静态资源路径**: `https://xx.xxx.com/web/`

### 环境变量处理

预渲染脚本会根据运行模式自动选择正确的 API 地址：

- **测试环境**：`https://qa-xx.xxx.com`
- **正式环境**：`https://xx.xxx.com`

应用在预渲染时会使用预渲染脚本提供的 Mock API 响应，不依赖构建时的环境变量。

### 静态资源处理

预渲染服务器使用 `envConfig.publicPath` 统一处理静态资源路径：

- **测试环境**：`publicPath = '/web/'`
  - 请求：`/web/assets/xxx.js` → 映射：`dist/assets/xxx.js`
- **正式环境**：`publicPath = 'https://xx.xxx.com/web/'`
  - 请求：`https://xx.xxx.com/web/assets/xxx.js` → 映射：`dist/assets/xxx.js`

处理逻辑：

1. 检查请求 URL 是否以 `envConfig.publicPath` 开头
2. 如果是，移除 `envConfig.publicPath` 前缀，获取相对路径
3. 在 `dist` 目录中查找对应文件
4. 如果文件存在则提供服务，否则让请求继续

### Mock API 拦截策略

预渲染使用精确匹配策略来拦截 API 请求：

- **完整 URL 匹配**：`${envConfig.apiBaseUrl}${mockApi.url}`
- **HTTP 方法匹配**：确保请求方法（GET/POST 等）与配置一致
- **精确路径匹配**：只匹配配置的完整路径，避免误拦截

这确保了只有配置的 API 请求才会被拦截和模拟，避免误拦截其他请求。

### 支持的 Content-Type

Mock API 支持多种响应内容类型：

- **application/json**（默认）：JSON 格式响应

  ```javascript
  {
    contentType: 'application/json',
    response: { code: 10001, data: {}, message: 'success' }
  }
  ```

- **text/plain**：纯文本响应

  ```javascript
  {
    contentType: 'text/plain',
    response: 'success'
  }
  ```

- **application/x-www-form-urlencoded**：表单数据响应

  ```javascript
  {
    contentType: 'application/x-www-form-urlencoded',
    response: { key1: 'value1', key2: 'value2' }
  }
  ```

- **其他类型**：直接返回 response 内容
  ```javascript
  {
    contentType: 'text/html',
    response: '<html><body>Hello</body></html>'
  }
  ```

## 性能提升

- **首次加载速度**：预渲染的页面可以立即显示内容，无需等待 JavaScript 加载和执行
- **SEO 优化**：搜索引擎可以直接抓取到完整的页面内容
- **用户体验**：减少了白屏时间，提升了页面加载体验

## 注意事项

1. 预渲染脚本需要先构建项目（生成 dist 目录）
2. 确保所有依赖的 API 都有对应的 mock 配置
3. 超时时间要根据页面复杂度合理设置
4. 内容选择器要确保能准确判断页面是否加载完成
