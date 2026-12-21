import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/(authenticated)/')({
  component: Home,
})

function Home() {
  return (
    <div className="p-8">
      <p>
        Lorem ipsum dolor sit amet consectetur adipisicing elit. Sint saepe
        explicabo omnis ipsum blanditiis porro, a iusto nobis voluptatibus,
        deleniti temporibus sapiente quasi? Voluptatum id consequuntur
        excepturi, nostrum dolor unde!
      </p>

      <button
        onClick={() => {
          throw new Error('oops!')
        }}
      >
        Click Me
      </button>
    </div>
  )
}
