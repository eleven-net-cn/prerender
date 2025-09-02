/**
 * @typedef {Object} MockApiConfig
 * @property {string} url - 需要模拟的API URL模式
 * @property {string} method - HTTP方法 (GET, POST, etc.)
 * @property {Object} response - 模拟响应数据
 * @property {number} [status=200] - HTTP状态码 (默认: 200)
 * @property {string} [contentType='application/json'] - 响应内容类型 (默认: application/json)
 */

/**
 * @typedef {Object} PrerenderRoute
 * @property {string} path - 需要预渲染的路由路径
 * @property {string[]} waitForSelectors - 等待页面内容的选择器，有一个出现即认为页面内容加载完成
 * @property {string[]} [waitForApis] - 等待完成的API URL模式列表
 * @property {boolean} [waitForNetworkIdle] - 是否等待网络空闲 (默认: true)
 * @property {number} [waitForTimeout] - 超时时间（毫秒）(默认: 60000)
 * @property {string} [queryParams] - 查询参数字符串（可选）
 * @property {MockApiConfig[]} [mockApis] - 该路由的API模拟配置
 * @property {string} [outputPath] - 自定义输出路径（可选）
 */

/**
 * @type {PrerenderRoute[]}
 */
const routes = [
  {
    path: '/activity/xxx', // 路径不包含查询参数
    queryParams: '',
    waitForTimeout: 90000, // 复杂页面90秒超时
    waitForSelectors: [
      '#app',
      '[data-v-]',
    ],
    waitForApis: ['/xx/xx/xx'],
    waitForNetworkIdle: true,
    mockApis: [
      {
        url: '/register',
        method: 'POST',
        status: 200,
        response: {
          code: 0,
          data: {
            token: 'mock-token-for-prerender',
          },
          message: 'success',
        },
      },
    ],
  },
]

export default routes
