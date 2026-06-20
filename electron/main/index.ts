import { app, BrowserWindow, shell, ipcMain, Notification } from 'electron'
import { join } from 'path'
import { initDb, closeDb } from './db'
import { registerIpc } from './ipc'

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    title: 'TodayFocuse',
    backgroundColor: '#0b0b0f',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  initDb()
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  closeDb()
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => closeDb())

// 渲染进程触发的桌面通知
ipcMain.handle('system:notify', (_e, title: string, body: string) => {
  if (Notification.isSupported()) {
    new Notification({ title, body }).show()
  }
})

// 番茄钟完成: 显示桌面通知 + 向所有窗口广播事件
ipcMain.handle('system:pomodoroComplete', (_e, payload: { taskId: number | null; type: string }) => {
  const isFocus = payload.type === 'focus'
  const title = isFocus ? '专注完成 🍅' : '休息结束'
  const body = isFocus ? '该休息一下了,喝杯水吧' : '开始新一轮专注吧'
  if (Notification.isSupported()) {
    new Notification({ title, body }).show()
  }
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('pomodoro:complete', payload)
  }
})
