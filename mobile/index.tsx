import React from 'react'
import { registerRootComponent } from 'expo'
import { StatusBar } from 'expo-status-bar'
import App from './App'

function Index() {
  return (
    <>
      <StatusBar style="light" backgroundColor="#1F2937" />
      <App />
    </>
  )
}

registerRootComponent(Index)

export default Index
