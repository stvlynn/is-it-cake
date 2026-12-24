package studio.slicelab.cake.platform

import android.app.Application
import com.pico.spatial.ui.foundation.dsl.launch
import studio.slicelab.cake.mainApp

class SpatialApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        launch(::mainApp)
    }
}
