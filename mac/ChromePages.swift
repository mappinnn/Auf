// The Auf pages that are open in Chrome.
import AppKit
import ScriptingBridge

/// Chrome's own command for a tab.
@objc private protocol Closable { func close() }

@MainActor struct ChromePages {
  static let chrome = "com.google.Chrome"
  let address: String
  /// There may be more than one Chrome, for example one that runs tests. Each is spoken to on its own, because a
  /// message to "Chrome" could reach the wrong one.
  var processes = NSRunningApplication.runningApplications(withBundleIdentifier: ChromePages.chrome).map(\.processIdentifier)

  private struct Page {
    let app: SBApplication, window: SBObject, tab: SBObject
    /// Position in the window, from 1.
    let index: Int
  }

  /// Whether macOS lets Auf control Chrome. The first time it asks the user, and this waits for the answer.
  nonisolated static func isAllowed(_ process: pid_t) -> Bool { permission(process, asks: true) != errAEEventNotPermitted }

  /// 0 is yes, -1743 is no and -1744 means that the user hasn't been asked yet.
  nonisolated static func permission(_ process: pid_t, asks: Bool) -> OSStatus {
    AEDeterminePermissionToAutomateTarget(NSAppleEventDescriptor(processIdentifier: process).aeDesc!, typeWildCard, typeWildCard, asks)
  }

  /// Brings the first page to the front. False if there is none.
  func show() -> Bool {
    guard let page = find().first else { return false }
    page.window.setValue(false, forKey: "minimized")
    page.window.setValue(page.index, forKey: "activeTabIndex")
    page.window.setValue(1, forKey: "index")
    page.app.activate()
    return true
  }

  /// Closes all pages. A window with nothing else in it closes as well.
  func close() {
    for page in find() where page.tab.responds(to: #selector(Closable.close)) { _ = page.tab.perform(#selector(Closable.close)) }
  }

  private func find() -> [Page] {
    processes.flatMap { process -> [Page] in
      guard ChromePages.isAllowed(process), let app = SBApplication(processIdentifier: process) else { return [] }
      app.timeout = 5 * 60 // In ticks, so 5 seconds.
      return elements("windows", of: app).flatMap { window in
        elements("tabs", of: window).enumerated().compactMap { index, tab in
          guard (value("URL", of: tab) as? String)?.hasPrefix(address) == true else { return nil }
          return Page(app: app, window: window, tab: tab, index: index + 1)
        }
      }
    }
  }

  private func elements(_ name: String, of object: SBObject) -> [SBObject] {
    (value(name, of: object) as? SBElementArray)?.get() as? [SBObject] ?? []
  }

  /// A Chrome that has just ended doesn't know its own properties any more, and asking for one would raise an exception.
  private func value(_ name: String, of object: SBObject) -> Any? {
    object.responds(to: Selector(name)) ? object.value(forKey: name) : nil
  }
}
