package main

import (
	"embed"
	"log"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// frontend/dist is the web app (../web) built with VITE_TARGET=desktop.
//
//go:embed all:frontend/dist
var assets embed.FS

func main() {
	app := application.New(application.Options{
		Name:        "Parkha",
		Description: "API client that saves your requests to your account",
		Services:    []application.Service{application.NewService(&Parkha{})},
		Assets:      application.AssetOptions{Handler: application.AssetFileServerFS(assets)},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:     "Parkha",
		Width:     1280,
		Height:    800,
		MinWidth:  900,
		MinHeight: 560,
		Mac: application.MacWindow{
			InvisibleTitleBarHeight: 40,
			Backdrop:                application.MacBackdropNormal,
			TitleBar:                application.MacTitleBarHiddenInset,
		},
		BackgroundColour: application.NewRGB(14, 16, 19),
		URL:              "/",
	})

	updates := &updater{app: app}
	updates.cleanup()
	appMenu := app.NewMenu()
	appMenu.AddRole(application.About)
	appMenu.Add("Check for Updates…").OnClick(func(*application.Context) { go updates.check(true) })
	appMenu.AddSeparator()
	appMenu.AddRole(application.ServicesMenu)
	appMenu.AddSeparator()
	appMenu.AddRole(application.Hide)
	appMenu.AddRole(application.HideOthers)
	appMenu.AddRole(application.UnHide)
	appMenu.AddSeparator()
	appMenu.AddRole(application.Quit)
	menuBar := app.NewMenu()
	menuBar.AddSubmenu("Parkha").Append(appMenu)
	menuBar.AddRole(application.EditMenu)
	menuBar.AddRole(application.ViewMenu)
	menuBar.AddRole(application.WindowMenu)
	app.Menu.Set(menuBar)

	// Quiet check on launch: only says something when there is an update.
	app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
		go func() {
			time.Sleep(3 * time.Second)
			updates.check(false)
		}()
	})

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
