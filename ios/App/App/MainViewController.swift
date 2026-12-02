import Capacitor

/// The app's web view. Registers InternNest's own native plugins (Capacitor finds packaged plugins by itself).
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(VideoTourPlugin())
        bridge?.registerPluginInstance(ListingPhotosPlugin())
    }
}
