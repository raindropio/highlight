import { mount, unmount, type ComponentProps } from 'svelte'
import App from './app.svelte'
import ipc from './ipc'
import type { CustomHighlight } from '../types'

//never a registered custom element: defined from a firefox content script it lands in the page registry
//and page scripts throw on any access to the node
const host = document.createElement('rdh-app')
const target = host.attachShadow({ mode: 'open' })

let highlights = $state.raw<CustomHighlight[]>([])
let pro = $state(false)
let nav = $state(false)
let hideNewToolbar = $state(false)

let send: Awaited<ReturnType<typeof ipc>> | undefined
let app: App | undefined

const props: ComponentProps<typeof App> = {
    get highlights() { return highlights },
    get pro() { return pro },
    get nav() { return nav },
    get hideNewToolbar() { return hideNewToolbar },
    onadd: highlight=>
        send?.({ type: 'RDH_ADD', payload: highlight }),
    onupdate: highlight=>
        send?.({ type: 'RDH_UPDATE', payload: highlight }),
    onremove: ({ _id })=>
        send?.({ type: 'RDH_REMOVE', payload: { _id } })
}

//host payloads are untrusted; the list also goes back to the host, and some hosts decode strictly (ios)
function pick(h: any): CustomHighlight {
    return {
        ...(typeof h?._id == 'string' ? { _id: h._id } : {}),
        ...(typeof h?.text == 'string' ? { text: h.text } : {}),
        ...(typeof h?.note == 'string' ? { note: h.note } : {}),
        ...(typeof h?.color == 'string' ? { color: h.color } : {}),
        ...(typeof h?.position == 'number' ? { position: h.position } : {})
    }
}

function enable() {
    //the page can drop the host, e.g. by replacing body content
    if (host.parentNode != document.body)
        document.body.appendChild(host)

    return app ??= mount(App, { target, props })
}

function disable() {
    if (app) {
        unmount(app)
        app = undefined
    }
    host.remove()
}

async function main() {
    send = await ipc(event=>{
        switch(event.type) {
            case 'RDH_APPLY':
                if (Array.isArray(event.payload))
                    highlights = event.payload.map(pick).filter(h=>h.text?.trim())
            break

            case 'RDH_CONFIG':
                if (typeof event.payload.pro == 'boolean')
                    pro = event.payload.pro

                if (typeof event.payload.nav == 'boolean')
                    nav = event.payload.nav

                if (typeof event.payload.hide_new_toolbar == 'boolean')
                    hideNewToolbar = event.payload.hide_new_toolbar

                if (event.payload.enabled === true)
                    enable()
                else if (event.payload.enabled === false)
                    disable()
            break

            case 'RDH_SCROLL':
                if (typeof event.payload._id == 'string')
                    app?.scrollTo(event.payload._id)
            break

            //config is optional: selection commands start the app with defaults
            case 'RDH_ADD_SELECTION':
                enable().addSelection(pick(event.payload))
            break

            case 'RDH_NOTE_SELECTION':
                enable().noteSelection()
            break
        }
    })

    send({ type: 'RDH_READY', payload: { url: location.href } })
}

main()