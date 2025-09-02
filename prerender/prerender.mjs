import { chromium } from 'playwright'
import handler from 'serve-handler'
import http from 'http'
import https from 'https'
import fs from 'fs/promises'
import { existsSync, readFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { execSync } from 'child_process'
import prerenderRoutes from './prerender.config.mjs'
import colors from 'picocolors'

// --- CONFIGURATION ---
const distPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const PORT = 1337

// Determine build mode from command-line arguments
const buildMode =
  process.argv.includes('--prod') || process.argv.includes('--production') ? 'production' : 'test'

// Environment-specific configurations
const ENV_CONFIGS = {
  test: {
    publicPath: '/web/',
    apiBaseUrl: 'https://xx.xxx.com',
  },
  production: {
    publicPath: '/web/',
    apiBaseUrl: 'https://xx.xxx.com',
  },
}
const envConfig = ENV_CONFIGS[buildMode]

console.log(colors.cyan(`🚀 运行模式: ${buildMode}`))
console.log(colors.cyan(`📁 基础路径: ${envConfig.publicPath}`))
console.log(colors.cyan(`🔗 API地址: ${envConfig.apiBaseUrl}`))
// ---------------------

function startStaticServer() {
  return new Promise(resolve => {
    const requestHandler = (req, res) => {
      // Handle Vue Router history mode by serving index.html for all routes
      const url = req.url || '/'
      console.log(colors.cyan(`📥 收到请求: ${url}`))

      // 检查是否是静态资源请求
      // 确定用于匹配的路径前缀
      const staticPathPrefix = buildMode === 'production' ? '/web/' : envConfig.publicPath

      if (url.startsWith(staticPathPrefix)) {
        console.log(colors.blue(`🎯 静态资源请求匹配: ${url} (前缀: ${staticPathPrefix})`))

        // 移除路径前缀，获取相对路径
        const localPath = url.substring(staticPathPrefix.length)
        const filePath = path.join(distPath, localPath)

        console.log(
          colors.gray(`📍 映射路径: ${envConfig.publicPath} + ${localPath} -> ${filePath}`),
        )

        // 如果本地文件存在，则提供服务
        if (existsSync(filePath)) {
          const ext = path.extname(filePath)
          const contentType =
            {
              '.js': 'application/javascript',
              '.css': 'text/css',
              '.png': 'image/png',
              '.jpg': 'image/jpeg',
              '.jpeg': 'image/jpeg',
              '.gif': 'image/gif',
              '.svg': 'image/svg+xml',
              '.ico': 'image/x-icon',
              '.woff': 'font/woff',
              '.woff2': 'font/woff2',
              '.ttf': 'font/ttf',
              '.eot': 'application/vnd.ms-fontobject',
            }[ext] || 'text/plain'

          console.log(colors.green(`✅ 提供静态资源: ${url} (${contentType})`))
          res.writeHead(200, { 'Content-Type': contentType })
          res.end(readFileSync(filePath))
          return
        }

        // 如果本地文件不存在，让请求继续（可能是外部资源）
        console.log(colors.red(`❌ 静态资源不存在: ${filePath}`))
        return handler(req, res, { public: distPath })
      }

      // For all other routes, serve index.html (Vue Router history mode)
      console.log(colors.yellow(`🏠 路由请求，返回 index.html: ${url}`))
      const indexPath = path.join(distPath, 'index.html')
      if (existsSync(indexPath)) {
        console.log(colors.green(`✅ 提供 index.html: ${indexPath}`))

        let htmlContent = readFileSync(indexPath, 'utf8')

        // 在预渲染时，将外部 CDN 路径替换为本地路径
        if (buildMode === 'production') {
          const cdnPath = envConfig.publicPath
          const localPath = '/web/' // 本地路径

          console.log(colors.blue(`🔄 替换 CDN 路径: ${cdnPath} -> ${localPath}`))

          // 统计替换前的 CDN 引用
          const cdnMatches = htmlContent.match(
            new RegExp(cdnPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
          )
          console.log(colors.gray(`📋 发现 ${cdnMatches ? cdnMatches.length : 0} 个 CDN 引用`))

          // 执行替换
          htmlContent = htmlContent.replace(
            new RegExp(cdnPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
            localPath,
          )

          // 验证替换结果
          const remainingCdnMatches = htmlContent.match(
            new RegExp(cdnPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
          )
          console.log(
            colors.green(
              `✅ CDN 路径替换完成，剩余 ${
                remainingCdnMatches ? remainingCdnMatches.length : 0
              } 个未替换`,
            ),
          )
        }

        res.writeHead(200, { 'Content-Type': 'text/html' })
        res.end(htmlContent)
      } else {
        console.log(colors.red(`❌ index.html 不存在: ${indexPath}`))
        return handler(req, res, { public: distPath })
      }
    }

    let server
    // Both test and production environments use HTTPS server
    const certPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'localhost.crt')
    const keyPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'localhost.key')

    // Generate self-signed certificate if it doesn't exist
    if (!existsSync(certPath) || !existsSync(keyPath)) {
      console.log(colors.yellow('🔐 生成自签名证书...'))
      try {
        execSync(
          `openssl req -x509 -newkey rsa:2048 -keyout "${keyPath}" -out "${certPath}" -days 365 -nodes -subj "/CN=localhost"`,
          { stdio: 'inherit' },
        )
      } catch (error) {
        console.log(colors.yellow('⚠️  无法生成证书，使用 HTTP 服务器'))
        server = http.createServer(requestHandler)
        server.listen(PORT, () => {
          console.log(colors.green(`🌐 预渲染服务器运行在 http://localhost:${PORT}`))
          resolve(server)
        })
        return
      }
    }

    const options = {
      key: readFileSync(keyPath),
      cert: readFileSync(certPath),
    }

    server = https.createServer(options, requestHandler)
    server.listen(PORT, () => {
      console.log(colors.green(`🔐 预渲染服务器运行在 https://localhost:${PORT}`))
      resolve(server)
    })
  })
}

/**
 * Setup API mocks for a route
 * @param {import('playwright').Page} page - Playwright page object
 * @param {Object} routeConfig - Route configuration
 */
async function setupApiMocks(page, routeConfig) {
  if (!routeConfig.mockApis || !Array.isArray(routeConfig.mockApis)) {
    return
  }

  // 添加一个通用的请求监听器来调试所有 API 请求
  await page.route('**/*', async route => {
    const requestUrl = route.request().url()
    const method = route.request().method()

    // 只记录 API 请求（包含我们的 API 域名）
    if (requestUrl.includes(envConfig.apiBaseUrl)) {
      console.log(colors.cyan(`  🔍 捕获API请求: ${method} ${requestUrl}`))
    }

    // 让请求继续，会被具体的 mock 拦截
    return route.continue()
  })

  for (const mockApi of routeConfig.mockApis) {
    // 精确匹配 host + path + method
    const fullUrl = `${envConfig.apiBaseUrl}${mockApi.url}`
    console.log(colors.blue(`  🔧 设置模拟API: ${mockApi.method} ${fullUrl}`))
    await page.route(fullUrl, async route => {
      // 检查 HTTP 方法是否匹配
      if (route.request().method() !== mockApi.method) {
        console.log(
          colors.yellow(
            `  ⚠️  方法不匹配: 期望 ${mockApi.method}, 实际 ${route.request().method()}`,
          ),
        )
        return route.continue()
      }

      const requestUrl = route.request().url()
      console.log(colors.green(`  📡 模拟API响应: ${mockApi.method} ${requestUrl}`))

      // 根据请求方法处理不同的响应格式
      const contentType = mockApi.contentType || 'application/json'
      let responseBody

      if (contentType === 'application/json') {
        responseBody = JSON.stringify(mockApi.response)
      } else if (contentType === 'text/plain') {
        responseBody = mockApi.response
      } else if (contentType === 'application/x-www-form-urlencoded') {
        responseBody = new URLSearchParams(mockApi.response).toString()
      } else {
        responseBody = mockApi.response
      }

      await route.fulfill({
        status: mockApi.status || 200,
        contentType,
        body: responseBody,
      })
    })
  }
}

/**
 * Wait for page content to be ready
 * @param {import('playwright').Page} page - Playwright page object
 * @param {Object} routeConfig - Route configuration
 * @returns {Promise<boolean>} - Whether content is ready
 */
async function waitForPageContent(page, routeConfig) {
  const timeout = routeConfig.waitForTimeout || 60000

  // 验证必需的配置
  if (
    !routeConfig.waitForSelectors ||
    !Array.isArray(routeConfig.waitForSelectors) ||
    routeConfig.waitForSelectors.length === 0
  ) {
    throw new Error(
      `路由 ${routeConfig.path} 未配置 waitForSelectors，请检查 prerender.config.mjs 配置`,
    )
  }

  const waitForSelectors = routeConfig.waitForSelectors
  const waitForApis = routeConfig.waitForApis || []
  const waitForNetworkIdle = routeConfig.waitForNetworkIdle !== false // 默认 true

  try {
    console.log(colors.gray(`  📋 选择器: ${waitForSelectors.join(', ')}`))
    if (waitForApis.length > 0) {
      console.log(colors.gray(`  📋 API: ${waitForApis.join(', ')}`))
    }

    // 1. 等待 DOM 加载完成
    await page.waitForLoadState('domcontentloaded', { timeout: 30000 })
    console.log(colors.gray('  ✅ DOM 内容已加载'))

    // 2. 等待网络空闲（如果启用）
    if (waitForNetworkIdle) {
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {
        console.log(colors.yellow('  ⏰ 网络空闲超时，继续执行...'))
      })
    }

    // 3. 等待特定 API 响应（如果配置）
    if (waitForApis.length > 0) {
      console.log(colors.blue(`  📡 等待 API 响应: ${waitForApis.join(', ')}`))

      // 监听所有网络请求
      const allRequests = []
      const allResponses = []
      const mockedApis = new Set()

      // 检查哪些 API 被 Mock 了
      const mockApiUrls = (routeConfig.mockApis || []).map(mockApi => mockApi.url)

      page.on('request', request => {
        allRequests.push(request.url())
        console.log(colors.gray(`    📡 请求: ${request.url()}`))
      })

      page.on('response', response => {
        allResponses.push(response.url())
        console.log(colors.gray(`    📡 响应: ${response.url()} (${response.status()})`))
      })

      // 等待 API 响应
      const apiPromises = waitForApis.map(apiUrl => {
        // 检查这个 API 是否被 Mock 了
        const isMocked = mockApiUrls.some(mockUrl => apiUrl.includes(mockUrl))

        if (isMocked) {
          console.log(colors.green(`    ✅ API ${apiUrl} 已被 Mock，跳过等待`))
          return Promise.resolve() // 立即解决，不等待
        }

        return page
          .waitForResponse(response => response.url().includes(apiUrl) && response.status() === 200)
          .catch(() => {
            console.log(colors.yellow(`  ⚠️  API ${apiUrl} 等待超时`))
            // 检查是否有类似的请求
            const similarRequests = allRequests.filter(url => url.includes(apiUrl.split('/').pop()))
            if (similarRequests.length > 0) {
              console.log(colors.gray(`    🔍 发现类似请求: ${similarRequests.join(', ')}`))
            }
          })
      })

      await Promise.allSettled(apiPromises)
      console.log(colors.gray('  ✅ API 响应等待完成'))
    }

    // 4. 检查选择器是否存在
    const hasAnySelector = await page.evaluate(selectors => {
      return selectors.some(selector => {
        const element = document.querySelector(selector)
        return element !== null
      })
    }, waitForSelectors)

    if (!hasAnySelector) {
      console.log(colors.yellow(`  ⚠️  未找到任何选择器，尝试等待 5 秒...`))
      await page.waitForTimeout(5000)
    }

    // 5. 等待选择器出现有意义的内容
    await page.waitForFunction(
      selectors => {
        return selectors.some(selector => {
          const element = document.querySelector(selector)
          if (!element || element.children.length === 0) {
            return false
          }

          // Check if element has meaningful content
          const innerHTML = element.innerHTML.trim()
          const textContent = element.textContent.trim()

          return innerHTML.length > 50 && textContent.length > 20
        })
      },
      waitForSelectors,
      { timeout },
    )

    console.log(colors.green('  ✅ 页面内容已加载完成'))
    return true
  } catch (error) {
    console.log(colors.red(`  ⏰ 内容等待超时: ${error.message}`))

    // Debug: log current page state
    try {
      const pageContent = await page.content()
      const hasApp = pageContent.includes('<div id="app">')
      const hasLayout = pageContent.includes('class="layout"')

      // Get actual page structure
      const actualElements = await page.evaluate(() => {
        const app = document.getElementById('app')
        if (!app) return { appExists: false, children: [] }

        const children = Array.from(app.children).map(child => ({
          tagName: child.tagName.toLowerCase(),
          className: child.className,
          id: child.id,
          childrenCount: child.children.length,
        }))

        return {
          appExists: true,
          children,
          appInnerHTML: app.innerHTML.substring(0, 200) + '...',
        }
      })

      console.log(colors.gray(`  🔍 页面调试信息:`))
      console.log(colors.gray(`    - 包含 #app: ${hasApp}`))
      console.log(colors.gray(`    - 包含 .layout: ${hasLayout}`))
      console.log(colors.gray(`    - 页面长度: ${pageContent.length} 字符`))
      console.log(colors.gray(`    - #app 子元素数量: ${actualElements.children.length}`))
      if (actualElements.children.length > 0) {
        console.log(colors.gray(`    - #app 子元素:`))
        actualElements.children.forEach((child, index) => {
          console.log(
            colors.gray(
              `      ${index + 1}. <${child.tagName}${
                child.className ? ` class="${child.className}"` : ''
              }${child.id ? ` id="${child.id}"` : ''}> (${child.childrenCount} 子元素)`,
            ),
          )
        })
      }
      console.log(colors.gray(`    - #app 内容预览: ${actualElements.appInnerHTML}`))
    } catch (debugError) {
      console.log(colors.gray(`  🔍 无法获取页面调试信息: ${debugError.message}`))
    }

    return false
  }
}

/**
 * Check if page has meaningful content
 * @param {import('playwright').Page} page - Playwright page object
 * @param {Object} routeConfig - Route configuration
 * @returns {Promise<boolean>} - Whether page has content
 */
async function hasPageContent(page, routeConfig) {
  if (
    !routeConfig.waitForSelectors ||
    !Array.isArray(routeConfig.waitForSelectors) ||
    routeConfig.waitForSelectors.length === 0
  ) {
    throw new Error(
      `路由 ${routeConfig.path} 未配置 waitForSelectors，请检查 prerender.config.mjs 配置`,
    )
  }

  const waitForSelectors = routeConfig.waitForSelectors

  return await page.evaluate(selectors => {
    const app = document.getElementById('app')
    if (!app || app.children.length === 0) {
      return false
    }

    // Check if any content selector has meaningful content
    const hasContent = selectors.some(selector => {
      const element = document.querySelector(selector)
      if (!element || element.children.length === 0) {
        return false
      }

      const innerHTML = element.innerHTML.trim()
      // Ensure content is not just whitespace or basic structure
      if (innerHTML.length < 100) {
        return false
      }

      // Check if content contains actual text (not just HTML tags)
      const textContent = element.textContent.trim()
      if (textContent.length < 50) {
        return false
      }

      return true
    })

    return hasContent
  }, waitForSelectors)
}

/**
 * Render a single route
 * @param {import('playwright').BrowserContext} browserContext - Browser context
 * @param {Object} routeConfig - Route configuration
 * @returns {Promise<boolean>} - Whether rendering was successful
 */
async function renderRoute(browserContext, routeConfig) {
  // 构建完整的 URL，包含查询参数
  const baseUrl = `https://localhost:${PORT}${routeConfig.path}`
  const queryParams = routeConfig.queryParams || '' // 使用配置中的查询参数
  const url = queryParams ? `${baseUrl}?${queryParams}` : baseUrl

  console.log()
  console.log(colors.cyan(`📄 预渲染页面: ${url}`))

  const page = await browserContext.newPage()
  let success = false

  try {
    // Setup API mocks
    await setupApiMocks(page, routeConfig)

    // 监听 JavaScript 错误
    const jsErrors = []

    page.on('pageerror', error => {
      jsErrors.push(error.message)
      console.log(colors.red(`  💥 JavaScript 错误: ${error.message}`))
    })

    page.on('console', msg => {
      if (msg.type() === 'error') {
        jsErrors.push(msg.text())
        console.log(colors.red(`  💥 控制台错误: ${msg.text()}`))
      }
    })

    // Navigate to the page
    await page.goto(url, { waitUntil: 'domcontentloaded' })

    // Wait for page content
    console.log(colors.blue(`  🔍 开始等待页面内容...`))
    const contentReady = await waitForPageContent(page, routeConfig)
    if (!contentReady) {
      console.log(colors.red(`  ❌ 等待页面内容失败: ${routeConfig.path}`))

      // 添加详细的失败分析
      try {
        const pageContent = await page.content()
        console.log(colors.gray(`  🔍 页面内容分析:`))
        console.log(colors.gray(`    - 页面长度: ${pageContent.length} 字符`))
        console.log(colors.gray(`    - 包含 #app: ${pageContent.includes('<div id="app">')}`))
        console.log(colors.gray(`    - 包含 .layout: ${pageContent.includes('class="layout"')}`))

        // 详细分析页面状态
        const pageAnalysis = await page.evaluate(() => {
          const analysis = {
            title: document.title,
            hasApp: !!document.getElementById('app'),
            appChildren: document.getElementById('app')?.children?.length || 0,
            appInnerHTML: document.getElementById('app')?.innerHTML?.substring(0, 200) || '',
            hasVueApp: !!(window.Vue || window.__VUE_DEVTOOLS_GLOBAL_HOOK__),
            hasRouter: !!(window.$router || window.__VUE_APP__?.$router),
            errors: [],
            scripts: Array.from(document.scripts)
              .map(s => s.src)
              .filter(Boolean),
            styles: Array.from(document.styleSheets)
              .map(s => s.href)
              .filter(Boolean),
          }

          // 检查错误
          if (document.title.includes('Error') || document.title.includes('404')) {
            analysis.errors.push('页面标题包含错误信息')
          }
          if (
            document.body.textContent.includes('Error') ||
            document.body.textContent.includes('404')
          ) {
            analysis.errors.push('页面内容包含错误信息')
          }
          if (
            document.body.textContent.includes('Cannot find module') ||
            document.body.textContent.includes('Module not found')
          ) {
            analysis.errors.push('模块加载错误')
          }

          return analysis
        })

        console.log(colors.gray(`    - 页面标题: ${pageAnalysis.title}`))
        console.log(colors.gray(`    - Vue 应用: ${pageAnalysis.hasVueApp}`))
        console.log(colors.gray(`    - Vue Router: ${pageAnalysis.hasRouter}`))
        console.log(colors.gray(`    - 脚本数量: ${pageAnalysis.scripts.length}`))
        console.log(colors.gray(`    - 样式数量: ${pageAnalysis.styles.length}`))

        if (pageAnalysis.errors.length > 0) {
          console.log(colors.red(`    - 页面错误: ${pageAnalysis.errors.join(', ')}`))
        }

        // 检查是否有 JavaScript 错误
        if (jsErrors.length > 0) {
          console.log(colors.red(`    - JavaScript 错误: ${jsErrors.join(', ')}`))
        }
      } catch (debugError) {
        console.log(colors.gray(`  🔍 无法分析页面内容: ${debugError.message}`))
      }

      return false
    }

    // Check if page has meaningful content
    const hasContent = await hasPageContent(page, routeConfig)
    if (!hasContent) {
      console.log(colors.red(`  ❌ 页面没有有效内容: ${routeConfig.path}`))
      return false
    }

    // Get the rendered HTML
    const html = await page.content()

    // Additional validation: ensure HTML has meaningful content
    if (!html || html.trim().length < 1000) {
      console.log(colors.red(`  ❌ HTML 内容过短或为空: ${routeConfig.path}`))
      return false
    }

    // Check if HTML contains basic structure
    if (!html.includes('<html') || !html.includes('<body') || !html.includes('</html>')) {
      console.log(colors.red(`  ❌ HTML 结构不完整: ${routeConfig.path}`))
      return false
    }

    // Determine output path - remove query parameters from path
    const cleanPath = routeConfig.path.split('?')[0] // Remove query parameters
    const outputPath = routeConfig.outputPath || cleanPath
    const outputDir = path.join(distPath, outputPath)
    const outputFile = path.join(outputDir, 'index.html')

    // Ensure output directory exists
    await fs.mkdir(outputDir, { recursive: true })

    // Write the HTML file only if all validations pass
    await fs.writeFile(outputFile, html, 'utf8')
    console.log(colors.green(`  ✅ 成功写入: ${outputFile}`))
    success = true
  } catch (error) {
    console.error(colors.red(`  ❌ 渲染错误 ${routeConfig.path}:`), error.message)
    success = false
  } finally {
    await page.close()
  }

  return success
}

/**
 * Main prerender function
 */
async function main() {
  console.log(colors.bold(colors.cyan('🚀 开始预渲染流程...')))

  let server
  let browser

  try {
    // Start static server
    server = await startStaticServer()

    // Launch browser
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    })

    const browserContext = await browser.newContext({
      viewport: { width: 375, height: 667 },
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.0 Mobile/15E148 Safari/604.1',
      ignoreHTTPSErrors: true, // Ignore SSL certificate errors for self-signed certificates
    })

    // Render each route with early termination on failure
    const results = []
    let hasFailure = false

    console.log(colors.cyan(`📋 开始预渲染 ${prerenderRoutes.length} 个页面...`))

    for (let i = 0; i < prerenderRoutes.length; i++) {
      const routeConfig = prerenderRoutes[i]
      console.log(
        colors.cyan(`\n[${i + 1}/${prerenderRoutes.length}] 处理页面: ${routeConfig.path}`),
      )

      const success = await renderRoute(browserContext, routeConfig)
      results.push({ path: routeConfig.path, success })

      if (!success) {
        hasFailure = true
        console.log(colors.red(`\n💥 页面预渲染失败: ${routeConfig.path}`))
        console.log(colors.red('🛑 预渲染流程终止，所有页面必须成功才能继续'))
        break
      } else {
        console.log(
          colors.green(
            `✅ [${i + 1}/${prerenderRoutes.length}] 页面预渲染成功: ${routeConfig.path}`,
          ),
        )
      }
    }

    // Report final results
    console.log(colors.bold('\n📊 预渲染结果汇总'))

    if (hasFailure) {
      const successful = results.filter(r => r.success)
      const failed = results.filter(r => !r.success)

      console.log(
        colors.red(`❌ 预渲染失败: ${failed.length} 个页面失败，${successful.length} 个页面成功`),
      )
      console.log(colors.red('📋 失败页面:'))
      failed.forEach(r => console.log(colors.red(`  - ${r.path}`)))

      if (successful.length > 0) {
        console.log(colors.yellow('📋 成功页面:'))
        successful.forEach(r => console.log(colors.yellow(`  - ${r.path}`)))
      }

      console.log(colors.red('\n💥 预渲染流程失败，打包流程终止'))
      process.exit(1)
    } else {
      console.log(colors.green(`✅ 所有 ${results.length} 个页面预渲染成功`))
      results.forEach((r, index) => {
        console.log(colors.green(`  ${index + 1}. ${r.path}`))
      })
      console.log(colors.bold(colors.green('\n🎉 预渲染流程完成，所有页面成功')))
    }
  } catch (error) {
    console.error(colors.red('💥 预渲染流程失败:'), error.message)
    process.exit(1)
  } finally {
    // Cleanup
    if (browser) {
      await browser.close()
    }
    if (server) {
      server.close()
      console.log(colors.gray('🛑 预渲染服务器已停止'))
    }
  }
}

// Run the prerender process
main().catch(error => {
  console.error(colors.red('💥 未处理的错误:'), error)
  process.exit(1)
})
