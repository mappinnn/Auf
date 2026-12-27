// The Auf app for the Dock. It starts the server in the project folder if none is running, shows the page in
// Chrome, and closes the page and stops its server when it quits. The page always comes from the project folder, so it is always
// the newest version.
import AppKit

let info = Bundle.main.infoDictionary ?? [:]
let folder = info["AufFolder"] as? String ?? ""
let node = info["AufNode"] as? String ?? ""
let address = info["AufAddress"] as? String ?? ""
let dryRun = ProcessInfo.processInfo.environment["AUF_DRY_RUN"] // A file: tests get the result there instead of on the screen.

struct Problem: Error { let text: String }

@MainActor final class Auf: NSObject, NSApplicationDelegate {
  private var server: Process?
  /// Closes as soon as Auf is gone, however that happens, and the server ends with it.
  private var lifeline: Pipe?
  private var messages = ""
  private var busy = false
  private var signals: DispatchSourceSignal?
  /// Nobody is there to read a message.
  private var isShuttingDown = false

  func applicationDidFinishLaunching(_: Notification) {
    signal(SIGTERM, SIG_IGN)
    signals = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
    signals?.setEventHandler { [self] in
      isShuttingDown = true
      NSApp.terminate(nil)
    }
    signals?.resume()
    show()
  }

  /// A click on the Dock icon while the app is already running.
  func applicationShouldHandleReopen(_: NSApplication, hasVisibleWindows _: Bool) -> Bool {
    show()
    return false
  }

  /// Quitting Auf closes its page as well.
  func applicationShouldTerminate(_: NSApplication) -> NSApplication.TerminateReply {
    // Logging out and shutting down come with a reason.
    let reason = NSAppleEventManager.shared().currentAppleEvent?.attributeDescriptor(forKeyword: AEKeyword(kAEQuitReason))
    let pages = ChromePages(address: address)
    // If closing the pages fails, macOS refuses every further attempt to quit. So Auf ends in any case, and its server with it.
    let emergency = DispatchWorkItem { _exit(0) }
    DispatchQueue.global().asyncAfter(deadline: .now() + 6, execute: emergency)
    if dryRun == nil { pages.close() }
    emergency.cancel()
    if dryRun == nil, !isShuttingDown, reason == nil, let process = pages.processes.first, !ChromePages.isAllowed(process) {
      let alert = NSAlert()
      alert.messageText = "The Auf window stays open"
      alert.informativeText = "macOS doesn't let Auf close it. You can allow that in System Settings, Privacy & Security, Automation: turn on Google Chrome under Auf."
      alert.addButton(withTitle: "Quit")
      alert.addButton(withTitle: "Open Settings")
      NSApp.activate(ignoringOtherApps: true)
      if alert.runModal() == .alertSecondButtonReturn {
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation")!)
      }
    }
    return .terminateNow
  }

  func applicationWillTerminate(_: Notification) {
    guard let server, server.isRunning else { return }
    server.terminate()
    let end = Date().addingTimeInterval(3)
    while server.isRunning, Date() < end { usleep(50_000) }
    if server.isRunning { kill(server.processIdentifier, SIGKILL) }
  }

  private func show() {
    guard !busy else { return }
    busy = true
    Task {
      defer { busy = false }
      do {
        if try await !answers() { try await start() }
        try await openPage()
      } catch {
        let text = (error as? Problem)?.text ?? error.localizedDescription
        if let dryRun { try? "Problem: \(text)".write(toFile: dryRun, atomically: true, encoding: .utf8); return }
        let alert = NSAlert()
        alert.messageText = "Auf could not start"
        alert.informativeText = text
        NSApp.activate(ignoringOtherApps: true)
        alert.runModal()
      }
    }
  }

  /// Whether Auf answers at its address. Another program there is a problem, because the solves belong to this address.
  private func answers() async throws -> Bool {
    var request = URLRequest(url: URL(string: address)!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 3)
    request.setValue("text/html", forHTTPHeaderField: "Accept")
    guard let (data, _) = try? await URLSession.shared.data(for: request) else { return false }
    if String(decoding: data, as: UTF8.self).contains("<title>Auf</title>") { return true }
    throw Problem(text: "Another program is using \(address). Quit it and try again.")
  }

  private func start() async throws {
    if server?.isRunning != true {
      let vite = folder + "/node_modules/vite/bin/vite.js"
      for file in [node, vite] where !FileManager.default.fileExists(atPath: file) { throw Problem(text: "This file is missing: \(file)") }
      let process = Process(), pipe = Pipe(), lifeline = Pipe()
      let endWithAuf = "data:text/javascript,process.stdin.on('end',()=>setTimeout(()=>process.exit(),2000)).resume()"
      process.executableURL = URL(fileURLWithPath: node)
      process.arguments = ["--import", endWithAuf, vite, "--port", String(URL(string: address)?.port ?? 5210), "--strictPort"]
      process.currentDirectoryURL = URL(fileURLWithPath: folder)
      process.environment = ProcessInfo.processInfo.environment.merging(["PATH": (node as NSString).deletingLastPathComponent + ":/usr/bin:/bin", "NO_COLOR": "1"]) { $1 }
      process.standardInput = lifeline
      process.standardOutput = FileHandle.nullDevice
      process.standardError = pipe
      messages = ""
      pipe.fileHandleForReading.readabilityHandler = { handle in
        let data = handle.availableData
        if data.isEmpty { handle.readabilityHandler = nil; return }
        let text = String(decoding: data, as: UTF8.self)
        Task { @MainActor in self.messages = String((self.messages + text).suffix(1000)) }
      }
      try process.run()
      server = process
      self.lifeline = lifeline
    }
    for _ in 0..<150 {
      if try await answers() { return }
      if server?.isRunning != true { break }
      try await Task.sleep(for: .milliseconds(100))
    }
    try await Task.sleep(for: .milliseconds(200))
    throw Problem(text: messages.isEmpty ? "The server in \(folder) does not answer." : messages)
  }

  /// Brings an open Auf page to the front. Only if there is none, it opens a window of its own.
  private func openPage() async throws {
    let arguments = ["--profile-directory=\(profile())", "--app=\(address)"]
    if let dryRun {
      let permission = ChromePages(address: address).processes.first.map { String(ChromePages.permission($0, asks: false)) } ?? "unknown"
      return try "\(arguments.joined(separator: " "))\npermission \(permission)\n".write(toFile: dryRun, atomically: true, encoding: .utf8)
    }
    guard let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: ChromePages.chrome) else { throw Problem(text: "Google Chrome is not installed. Auf needs it for the Bluetooth connection.") }
    if ChromePages(address: address).show() { return }
    let configuration = NSWorkspace.OpenConfiguration()
    configuration.arguments = arguments
    configuration.createsNewApplicationInstance = true // A running Chrome takes over the arguments.
    _ = try await NSWorkspace.shared.openApplication(at: app, configuration: configuration)
    // Better to be asked for permission now than when quitting. It waits for the answer, so not here.
    Task {
      try? await Task.sleep(for: .seconds(2)) // The process that only handed over the arguments is gone then.
      if let process = ChromePages(address: address).processes.first { Task.detached { _ = ChromePages.isAllowed(process) } }
    }
  }

  /// The Chrome profile with the solves. Every profile has storage of its own.
  private func profile() -> String {
    let files = FileManager.default, url = URL(string: address)
    let chrome = files.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Google/Chrome")
    let storage = "IndexedDB/\(url?.scheme ?? "http")_\(url?.host ?? "localhost")_\(url?.port ?? 5210).indexeddb.leveldb"
    let used = ((try? files.contentsOfDirectory(atPath: chrome.path)) ?? []).compactMap { name -> (name: String, date: Date)? in
      let path = chrome.appendingPathComponent(name).appendingPathComponent(storage).path
      guard let date = (try? files.attributesOfItem(atPath: path))?[.modificationDate] as? Date else { return nil }
      return (name, date)
    }
    return used.max { $0.date < $1.date }?.name ?? "Default"
  }
}

@main struct Main {
  @MainActor static func main() {
    let app = NSApplication.shared, auf = Auf(), menu = NSMenu(), item = NSMenuItem(), sub = NSMenu()
    sub.addItem(withTitle: "Quit Auf", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    item.submenu = sub
    menu.addItem(item)
    app.mainMenu = menu
    app.delegate = auf
    app.setActivationPolicy(.regular)
    withExtendedLifetime(auf) { app.run() }
  }
}
